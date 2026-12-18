// Build-time loader for the Dispatches blog (/dispatches).
//
// Posts come from two places and are merged into one feed, newest first:
//
//   1. The `news` collection in Firestore, written from the /admin editor.
//      Bodies are Markdown (plain paragraphs work too) rendered with `marked`.
//   2. Markdown files in src/data/dispatches/<slug>.md, committed to the repo.
//      This is how contributors without admin access (e.g. the Delve, Die,
//      Repeat weekly tips) publish: add a file, merge, deploy. Format is
//      documented in docs/publishing-dispatches.md.
//
// If both define the same slug, the visible Firestore (admin) post wins, so the
// owner can override a file post's text from the admin. To take a file post
// down, set `hidden: true` in its front matter (or delete the file).
//
// Node/build-time only (it goes through catalog.ts → firebase-admin).

import { marked } from "marked";
import { getNews } from "./catalog";
import { NEWS_TAGS, type NewsPost, type NewsTag } from "./types";

export interface Dispatch extends NewsPost {
  /** Rendered body. */
  html: string;
  /** Plain-text teaser: `summary`, else the start of the body. */
  excerpt: string;
  /** Byline (defaults to the studio). */
  author: string;
  source: "admin" | "file";
}

export const DEFAULT_AUTHOR = "Darktier Studios";

interface MarkdownModule {
  frontmatter: Record<string, unknown>;
  compiledContent: () => Promise<string>;
}

const files = import.meta.glob<MarkdownModule>("../data/dispatches/*.md", { eager: true });

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Strip tags and collapse whitespace, then cut to ~n chars on a word boundary. */
export function excerptFromHtml(html: string, n = 220): string {
  const text = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= n) return text;
  const cut = text.slice(0, n);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), n * 0.6)).replace(/[\s,.;:–—-]+$/, "")}…`;
}

function str(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  // YAML turns an unquoted 2026-12-21 into a Date; keep it as YYYY-MM-DD.
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  return s ? s : null;
}

async function fromFiles(): Promise<Dispatch[]> {
  const out: Dispatch[] = [];
  for (const [path, mod] of Object.entries(files)) {
    const slug = path.split("/").pop()!.replace(/\.md$/, "");
    const fm = mod.frontmatter ?? {};
    const where = `src/data/dispatches/${slug}.md`;
    const title = str(fm.title);
    // An unquoted YAML date arrives as a Date or a midnight-UTC ISO string.
    const date = str(fm.date)?.replace(/^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.000)?Z$/, "$1") ?? null;
    const tag = (str(fm.tag) ?? "News") as NewsTag;
    // Fail the build loudly on a malformed post rather than publish it broken.
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      throw new Error(`[dispatches] ${where}: file name must be lowercase-words-with-dashes`);
    }
    if (!title) throw new Error(`[dispatches] ${where}: missing "title" in front matter`);
    if (!date || !DATE_RE.test(date)) throw new Error(`[dispatches] ${where}: "date" must be YYYY-MM-DD`);
    if (!NEWS_TAGS.includes(tag)) {
      throw new Error(`[dispatches] ${where}: "tag" must be one of ${NEWS_TAGS.join(", ")}`);
    }
    const html = await mod.compiledContent();
    const summary = str(fm.summary);
    out.push({
      slug,
      title,
      date,
      tag,
      link: str(fm.link),
      image: str(fm.image),
      summary,
      hidden: fm.hidden === true,
      body: "",
      html,
      excerpt: summary ?? excerptFromHtml(html),
      author: str(fm.author) ?? DEFAULT_AUTHOR,
      source: "file",
    });
  }
  return out;
}

function fromAdmin(posts: NewsPost[]): Dispatch[] {
  return posts.map((p) => {
    const html = marked.parse(p.body ?? "", { async: false });
    const summary = str(p.summary);
    return {
      ...p,
      tag: NEWS_TAGS.includes(p.tag) ? p.tag : "News",
      html,
      summary,
      excerpt: summary ?? excerptFromHtml(html),
      author: str(p.author) ?? DEFAULT_AUTHOR,
      source: "admin" as const,
    };
  });
}

/** Today as YYYY-MM-DD in the studio's time zone (Grand Rapids). */
export function todayISO(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Detroit" });
}

let _all: Promise<Dispatch[]> | undefined;

/**
 * Every visible dispatch, newest first (ties: title A→Z for a stable order).
 * Posts dated after today are held back, so a post can be written ahead and
 * goes out with the first deploy on or after its date.
 */
export function getDispatches(): Promise<Dispatch[]> {
  _all ??= (async () => {
    const admin = fromAdmin(await getNews());
    const adminSlugs = new Set(admin.map((p) => p.slug));
    const file = (await fromFiles()).filter((p) => !p.hidden && !adminSlugs.has(p.slug));
    const today = todayISO();
    return [...admin, ...file].filter((p) => p.date <= today).sort(
      (a, b) => String(b.date).localeCompare(String(a.date)) || a.title.localeCompare(b.title),
    );
  })();
  return _all;
}

export interface DispatchMonth {
  /** "YYYY". */
  year: string;
  /** "MM". */
  month: string;
  /** "YYYY-MM". */
  key: string;
  /** Site path of the month's archive page, e.g. "/dispatches/2026/12". */
  href: string;
  posts: Dispatch[];
}

/** Visible dispatches grouped by month, newest month first. */
export async function getDispatchMonths(): Promise<DispatchMonth[]> {
  const months = new Map<string, DispatchMonth>();
  for (const post of await getDispatches()) {
    const [year, month] = post.date.split("-");
    const key = `${year}-${month}`;
    let m = months.get(key);
    if (!m) {
      m = { year, month, key, href: `/dispatches/${year}/${month}`, posts: [] };
      months.set(key, m);
    }
    m.posts.push(post);
  }
  return [...months.values()].sort((a, b) => b.key.localeCompare(a.key));
}

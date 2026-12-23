// Build-time loader for the homepage's Dispatches band. The baked-in posts are
// the starting point; DispatchesLive.tsx refreshes them in the browser.
//
// The blog itself (/dispatches/**) isn't built here: the `dispatches` Cloud
// Function serves it straight from the Firestore `news` collection, so posts
// go live without a deploy. See functions/blog.js.
//
// Node/build-time only (it goes through catalog.ts → firebase-admin).

import { marked } from "marked";
import { getNews } from "./catalog";
import { NEWS_TAGS, type NewsPost } from "./types";

export interface Dispatch extends NewsPost {
  /** Plain-text teaser: `summary`, else the start of the body. */
  excerpt: string;
  /** Byline (defaults to the studio). */
  author: string;
}

export const DEFAULT_AUTHOR = "Darktier Studios";

/** Strip tags and collapse whitespace, then cut to ~n chars on a word boundary. */
export function excerptFromHtml(html: string, n = 220): string {
  const text = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/?(?:a|b|code|del|em|i|ins|strong)\b[^>]*>/gi, "") // inline tags don't separate words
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
  const s = String(v ?? "").trim();
  return s ? s : null;
}

function toDispatches(posts: NewsPost[]): Dispatch[] {
  return posts.map((p) => {
    const html = marked.parse(p.body ?? "", { async: false });
    const summary = str(p.summary);
    return {
      ...p,
      tag: NEWS_TAGS.includes(p.tag) ? p.tag : "News",
      summary,
      excerpt: summary ?? excerptFromHtml(html),
      author: str(p.author) ?? DEFAULT_AUTHOR,
    };
  });
}

/** Today as YYYY-MM-DD in the studio's time zone (Grand Rapids). */
export function todayISO(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Detroit" });
}

/** Visible dispatches dated today or earlier, newest first (ties: title A→Z). */
export async function getDispatches(): Promise<Dispatch[]> {
  const today = todayISO();
  return toDispatches(await getNews())
    .filter((p) => p.date <= today)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.title.localeCompare(b.title));
}

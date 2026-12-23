// Pure rendering for the Dispatches blog (/dispatches/**): takes the posts from
// Firestore plus the site's page shell and returns finished HTML, RSS or a
// sitemap. No Firebase imports here, so it's unit-testable with `node --test`.
//
// The shell is a page the Astro site builds (src/pages/dispatch-shell.astro):
// the normal layout, nav, footer and styles with placeholders where a post
// goes. That keeps the blog looking like the rest of the site without a second
// copy of the layout here.

import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
import { TAGS, todayISO } from "./dispatch.js";

export const SITE = "https://darktierstudios.com";
const SITE_NAME = "Darktier Studios";
const DEFAULT_IMAGE = "/assets/og-default.png";
const DESCRIPTION = "News, playtest calls, releases and weekly tips from Darktier Studios";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// ---------------------------------------------------------------- posts

/** Post bodies go live with no review step, so scripts, event handlers and
 *  javascript: links are stripped (the admin signs in on this same origin). */
const SANITIZE = {
  allowedTags: [...sanitizeHtml.defaults.allowedTags, "img", "del", "ins", "details", "summary"],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title", "width", "height"],
    code: ["class"],
    ol: ["start"],
    th: ["align"],
    td: ["align"],
  },
  allowedSchemes: ["http", "https", "mailto"],
};

export function renderBody(markdown) {
  return sanitizeHtml(marked.parse(String(markdown ?? ""), { async: false }), SANITIZE);
}

/** Plain-text teaser: the start of the body, cut on a word boundary. */
export function excerptFromHtml(html, n = 220) {
  const text = html
    .replace(/<\/?(?:a|b|code|del|em|i|ins|strong)\b[^>]*>/gi, "") // inline tags don't separate words
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= n) return text;
  const cut = text.slice(0, n);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), n * 0.6)).replace(/[\s,.;:–—-]+$/, "")}…`;
}

const httpUrl = (v) => (/^https?:\/\//.test(v ?? "") ? v : null);
const imageUrl = (v) => (/^(https:\/\/|\/(?!\/))/.test(v ?? "") ? v : null);

/**
 * Firestore docs → the posts the public may see, newest first (ties: title
 * A→Z). Hidden posts are dropped; posts dated after today wait for their day.
 */
export function publicPosts(docs, now = new Date()) {
  const today = todayISO(now);
  return docs
    .filter((p) => p && !p.hidden && p.slug && p.title && /^\d{4}-\d{2}-\d{2}$/.test(p.date ?? "") && p.date <= today)
    .map((p) => {
      const html = renderBody(p.body);
      return {
        slug: p.slug,
        title: p.title,
        date: p.date,
        tag: TAGS.includes(p.tag) ? p.tag : "News",
        author: p.author?.trim() || SITE_NAME,
        image: imageUrl(p.image),
        link: httpUrl(p.link),
        html,
        excerpt: p.summary?.trim() || excerptFromHtml(html),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

/** Posts grouped by month, newest month first. */
export function byMonth(posts) {
  const months = new Map();
  for (const post of posts) {
    const [year, month] = post.date.split("-");
    const key = `${year}-${month}`;
    if (!months.has(key)) {
      months.set(key, { year, month, key, href: `/dispatches/${year}/${month}`, label: `${MONTHS[month - 1]} ${year}`, posts: [] });
    }
    months.get(key).posts.push(post);
  }
  return [...months.values()].sort((a, b) => b.key.localeCompare(a.key));
}

// ---------------------------------------------------------------- shell

const TOKENS = {
  title: "DISPATCH_SHELL_TITLE",
  description: "DISPATCH_SHELL_DESCRIPTION",
  image: `${SITE}/DISPATCH_SHELL_IMAGE`,
  url: `${SITE}/dispatch-shell`,
  head: "<!--DISPATCH_SHELL_HEAD-->",
  body: "<!--DISPATCH_SHELL_BODY-->",
};

/** True if `html` is really the shell (not an error page or an older build). */
export const isShell = (html) => Object.values(TOKENS).every((t) => html.includes(t));

/** Fill the shell. One pass, so text inside a post can't be taken for a token. */
function page(shell, { title, description, path, image, head = "", body, article = false }) {
  const values = {
    [TOKENS.title]: esc(title),
    [TOKENS.description]: esc(description),
    [TOKENS.image]: esc(new URL(image || DEFAULT_IMAGE, SITE).href),
    [TOKENS.url]: esc(SITE + path),
    [TOKENS.head]: head,
    [TOKENS.body]: body,
  };
  const html = article ? shell.replace('property="og:type" content="website"', 'property="og:type" content="article"') : shell;
  return html.replace(new RegExp(Object.keys(values).join("|"), "g"), (token) => values[token]);
}

// ---------------------------------------------------------------- pages

const dateLabel = (d) => {
  const [y, m, day] = d.split("-").map(Number);
  return `${MONTHS[m - 1]} ${day}, ${y}`;
};
const tagClass = (tag) => (tag === "Playtest call" ? "tag tag-accent" : tag === "Tips" ? "tag tag-outline" : "tag tag-neutral");
const meta = (p, attrs = "") =>
  `<div class="dispatch-meta"${attrs}><span class="${tagClass(p.tag)}">${esc(p.tag)}</span><span class="dispatch-date"><time datetime="${p.date}">${dateLabel(p.date)}</time> · ${esc(p.author)}</span></div>`;
const count = (n) => `${n} post${n === 1 ? "" : "s"}`;

function archive(months, current) {
  if (!current) return `<p class="privacy-meta">No dispatches yet. Check back soon.</p>`;
  const years = [...new Set(months.map((m) => m.year))];
  const yearRow = years
    .map((y) => {
      const on = y === current.year;
      return `<a href="${months.find((m) => m.year === y).href}" class="archive-chip${on ? " is-current" : ""}"${on ? ' aria-current="true"' : ""}>${y}</a>`;
    })
    .join("");
  // Every month of the year, so the row reads Jan → Dec; empty ones are muted.
  const monthRow = MONTHS.map((name, i) => {
    const m = months.find((x) => x.key === `${current.year}-${String(i + 1).padStart(2, "0")}`);
    const label = name.slice(0, 3);
    if (!m) return `<span class="archive-chip is-empty" aria-hidden="true">${label}</span>`;
    const on = m === current;
    return `<a href="${m.href}" class="archive-chip${on ? " is-current" : ""}"${on ? ' aria-current="page"' : ""} title="${count(m.posts.length)}">${label}</a>`;
  }).join("");
  const i = months.indexOf(current);
  const newer = months[i - 1];
  const older = months[i + 1];
  const cards = current.posts
    .map(
      (p) => `<article class="dispatch">${meta(p)}
<h3 class="dispatch-title"><a href="/dispatches/${p.slug}">${esc(p.title)}</a></h3>
<p class="dispatch-body">${esc(p.excerpt)}</p>
<div style="margin-top:14px"><a href="/dispatches/${p.slug}" style="font-size:14px" aria-label="Read: ${esc(p.title)}">Read the dispatch ▸</a></div>
</article>`,
    )
    .join("\n");
  return `<nav class="archive-picker" aria-label="Dispatches by month"><div class="archive-row">${yearRow}</div><div class="archive-row">${monthRow}</div></nav>
<h2 class="archive-heading">${current.label} <span>· ${count(current.posts.length)}</span></h2>
<div class="dispatch-feed">${cards}</div>
<nav class="archive-pager" aria-label="Other months">${newer ? `<a href="${newer.href}">◂ ${newer.label}</a>` : "<span></span>"}${older ? `<a href="${older.href}">${older.label} ▸</a>` : "<span></span>"}</nav>`;
}

const BACK = `<p class="kicker"><a href="/dispatches" style="color:inherit;text-decoration:none">Dispatches</a></p>`;

function listing(shell, months, current, { index }) {
  const heading = index ? "Dispatches" : current.label;
  return page(shell, {
    title: index ? "Dispatches" : `Dispatches · ${current.label}`,
    description: index ? `${DESCRIPTION}, a one-person tabletop and TTRPG game studio.` : `${DESCRIPTION}, ${current.label}.`,
    path: index ? "/dispatches" : current.href,
    body: `<div class="container">
<section style="padding:84px 0 28px">
${index ? '<p class="kicker">From the studio</p>' : BACK}
<h1 style="font-size:clamp(40px,6vw,72px);line-height:1.04;letter-spacing:-0.02em;margin:0 0 0 -0.06em">${heading}</h1>
<p class="privacy-meta">News, playtest calls, releases and weekly tips. <a href="/dispatches/rss.xml">Follow by RSS</a></p>
</section>
<section style="padding:0 0 84px">${archive(months, current)}</section>
</div>`,
  });
}

function postPage(shell, posts, i) {
  const post = posts[i];
  const newer = posts[i - 1];
  const older = posts[i + 1];
  const url = `${SITE}/dispatches/${post.slug}`;
  const org = { "@type": "Organization", name: SITE_NAME, url: SITE };
  const ld = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt,
    datePublished: post.date,
    url,
    mainEntityOfPage: url,
    image: new URL(post.image || DEFAULT_IMAGE, SITE).href,
    author: post.author === SITE_NAME ? org : { "@type": "Person", name: post.author },
    publisher: org,
  };
  return page(shell, {
    title: post.title,
    description: post.excerpt,
    path: `/dispatches/${post.slug}`,
    image: post.image,
    article: true,
    head: `<meta property="article:published_time" content="${post.date}" />
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`,
    body: `<div class="container">
<section style="padding:84px 0 28px">
${BACK}
<h1 style="font-size:clamp(36px,5.5vw,64px);line-height:1.06;letter-spacing:-0.02em;margin:0 0 0 -0.04em">${esc(post.title)}</h1>
${meta(post, ' style="margin-top:18px"')}
</section>
<article class="privacy dispatch-post">
${post.image ? `<img class="dispatch-hero" src="${esc(post.image)}" alt="" />` : ""}
${post.html}
${post.link ? `<p style="margin-top:28px"><a href="${esc(post.link)}" target="_blank" rel="noopener">Read more ▸</a></p>` : ""}
<nav class="dispatch-pager" aria-label="More dispatches">${newer ? `<a href="/dispatches/${newer.slug}">◂ Newer: ${esc(newer.title)}</a>` : "<span></span>"}${older ? `<a href="/dispatches/${older.slug}">Older: ${esc(older.title)} ▸</a>` : "<span></span>"}</nav>
<p><a href="/dispatches">All dispatches</a></p>
</article>
</div>`,
  });
}

function notFound(shell) {
  return page(shell, {
    title: "Off the map",
    description: "That dispatch isn't here.",
    path: "/dispatches",
    head: `<meta name="robots" content="noindex" />`,
    body: `<div class="container" style="min-height:64vh;display:grid;align-content:center;padding:120px 0">
<p class="kicker">Error · 404</p>
<h1 style="font-size:clamp(44px,7vw,88px);line-height:1.04;letter-spacing:-0.02em;margin:0 0 0 -0.06em;max-width:14ch">Off the map.</h1>
<p style="font-size:16px;line-height:28px;max-width:48ch;margin:24px 0 32px">That dispatch was moved, taken down, or never existed.</p>
<div><a class="btn btn-primary" href="/dispatches" style="text-decoration:none">All dispatches</a></div>
</div>`,
  });
}

// ---------------------------------------------------------------- feeds

const cdata = (s) => `<![CDATA[${s.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
/** Feed readers don't resolve site-relative links; make href/src absolute. */
const absolutize = (html) => html.replace(/\b(href|src)="\/(?!\/)/g, `$1="${SITE}/`);
/** "YYYY-MM-DD" → RFC 822 date at noon UTC (no time is stored). */
const rfc822 = (d) => new Date(`${d}T12:00:00Z`).toUTCString();

export function rss(posts) {
  const items = posts
    .slice(0, 30)
    .map((p) => {
      const url = `${SITE}/dispatches/${p.slug}`;
      return `    <item>
      <title>${esc(p.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${rfc822(p.date)}</pubDate>
      <category>${esc(p.tag)}</category>
      <dc:creator>${esc(p.author)}</dc:creator>
      <description>${esc(p.excerpt)}</description>
      <content:encoded>${cdata(absolutize(p.html))}</content:encoded>
    </item>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${SITE_NAME} — Dispatches</title>
    <link>${SITE}/dispatches</link>
    <atom:link href="${SITE}/dispatches/rss.xml" rel="self" type="application/rss+xml" />
    <description>${DESCRIPTION}.</description>
    <language>en-us</language>
${posts[0] ? `    <lastBuildDate>${rfc822(posts[0].date)}</lastBuildDate>\n` : ""}${items}
  </channel>
</rss>
`;
}

export function sitemap(posts) {
  const paths = ["/dispatches", ...byMonth(posts).map((m) => m.href), ...posts.map((p) => `/dispatches/${p.slug}`)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((p) => `  <url><loc>${SITE}${p}</loc></url>`).join("\n")}
</urlset>
`;
}

// ---------------------------------------------------------------- routing

/**
 * Answer a request. `path` is the full site path ("/dispatches/<slug>") behind
 * the Hosting rewrite. `getShell` is only called for HTML pages.
 */
export async function respond(path, docs, getShell, now = new Date()) {
  const posts = publicPosts(docs, now);
  const rest = path.replace(/^\/dispatches(?=\/|$)/, "").replace(/^\/+|\/+$/g, "");
  if (rest === "rss.xml") return { status: 200, type: "application/rss+xml; charset=utf-8", body: rss(posts) };
  if (rest === "sitemap.xml") return { status: 200, type: "application/xml; charset=utf-8", body: sitemap(posts) };

  const shell = await getShell();
  const html = (body, status = 200) => ({ status, type: "text/html; charset=utf-8", body });
  const months = byMonth(posts);
  if (!rest) return html(listing(shell, months, months[0], { index: true }));
  const m = /^(\d{4})\/(\d{2})$/.exec(rest);
  if (m) {
    const current = months.find((x) => x.key === `${m[1]}-${m[2]}`);
    return current ? html(listing(shell, months, current, { index: false })) : html(notFound(shell), 404);
  }
  const i = posts.findIndex((p) => p.slug === rest);
  return i >= 0 ? html(postPage(shell, posts, i)) : html(notFound(shell), 404);
}

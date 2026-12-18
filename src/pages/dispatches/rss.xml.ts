import type { APIRoute } from "astro";
import { site } from "../../data/site";
import { getDispatches } from "../../lib/dispatches";

// RSS 2.0 feed of the Dispatches blog at /dispatches/rss.xml (latest 30 posts,
// full HTML bodies). Built at deploy time like every other page.
const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cdata = (s: string) => `<![CDATA[${s.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;

/** Feed readers don't resolve site-relative links; make href/src absolute. */
const absolutize = (html: string) => html.replace(/\b(href|src)="\/(?!\/)/g, `$1="${site.url}/`);

/** "YYYY-MM-DD" → RFC 822 date at noon UTC (no time is stored). */
const rfc822 = (d: string) => new Date(`${d}T12:00:00Z`).toUTCString();

export const GET: APIRoute = async () => {
  const posts = (await getDispatches()).slice(0, 30);
  const self = new URL("/dispatches/rss.xml", site.url).href;
  const items = posts
    .map((p) => {
      const url = new URL(`/dispatches/${p.slug}`, site.url).href;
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
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${esc(site.name)} — Dispatches</title>
    <link>${site.url}/dispatches</link>
    <atom:link href="${self}" rel="self" type="application/rss+xml" />
    <description>${esc("News, playtest calls, releases and weekly tips from Darktier Studios.")}</description>
    <language>en-us</language>
${posts[0] ? `    <lastBuildDate>${rfc822(posts[0].date)}</lastBuildDate>\n` : ""}${items}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
};

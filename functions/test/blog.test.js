import { test } from "node:test";
import assert from "node:assert/strict";
import { isShell, publicPosts, renderBody, respond } from "../blog.js";

const NOW = new Date("2026-12-23T15:00:00Z");
const SHELL = `<head><title>DISPATCH_SHELL_TITLE · Darktier Studios</title><meta name="description" content="DISPATCH_SHELL_DESCRIPTION" />
<link rel="canonical" href="https://darktierstudios.com/dispatch-shell" /><meta property="og:type" content="website" />
<meta property="og:image" content="https://darktierstudios.com/DISPATCH_SHELL_IMAGE" /><!--DISPATCH_SHELL_HEAD--></head><body><!--DISPATCH_SHELL_BODY--></body>`;
const DOCS = [
  { slug: "tip", title: 'Tip: "$&" <b>', date: "2026-12-21", tag: "Tips", body: "Hello **there**. See [games](/games).", hidden: false },
  { slug: "old", title: "Old", date: "2026-08-17", tag: "News", body: "Old text" }, // no `hidden` field: visible
  { slug: "draft", title: "Draft", date: "2026-12-01", tag: "News", body: "x", hidden: true },
  { slug: "later", title: "Later", date: "2026-12-24", tag: "News", body: "x", hidden: false },
];
const get = (path, docs = DOCS, now = NOW) => respond(path, docs, async () => SHELL, now);

test("publicPosts: hides drafts and future posts, newest first", () => {
  assert.deepEqual(publicPosts(DOCS, NOW).map((p) => p.slug), ["tip", "old"]);
  // A scheduled post appears on its day, in Grand Rapids time.
  assert.equal(publicPosts(DOCS, new Date("2026-12-24T04:59:00Z")).length, 2);
  assert.equal(publicPosts(DOCS, new Date("2026-12-24T05:01:00Z"))[0].slug, "later");
});

test("post page: metadata in the HTML, text escaped, no leftover placeholders", async () => {
  const r = await get("/dispatches/tip");
  assert.equal(r.status, 200);
  assert.match(r.body, /<title>Tip: &quot;\$&amp;&quot; &lt;b&gt; · Darktier Studios<\/title>/);
  assert.match(r.body, /rel="canonical" href="https:\/\/darktierstudios.com\/dispatches\/tip"/);
  assert.match(r.body, /og:type" content="article"/);
  assert.match(r.body, /assets\/og-default.png/);
  assert.match(r.body, /<strong>there<\/strong>/);
  assert.match(r.body, /name="description" content="Hello there. See games."/);
  assert.match(r.body, /Older: Old ▸/);
  assert.doesNotMatch(r.body, /DISPATCH_SHELL|dispatch-shell/);
});

test("hidden, scheduled and unknown posts are 404", async () => {
  for (const p of ["draft", "later", "nope", "2026/12/x", "2026/11"]) {
    const r = await get(`/dispatches/${p}`);
    assert.equal(r.status, 404, p);
    assert.match(r.body, /noindex/);
  }
});

test("index shows the newest month; month pages and empty blog work", async () => {
  const index = await get("/dispatches");
  assert.match(index.body, /December 2026 <span>· 1 post</);
  assert.match(index.body, /href="\/dispatches\/2026\/08"/);
  assert.match((await get("/dispatches/2026/08")).body, /<h1[^>]*>August 2026</);
  assert.match((await get("/dispatches", [])).body, /No dispatches yet/);
});

test("rss and sitemap: public posts only, absolute links, no shell needed", async () => {
  const noShell = () => Promise.reject(new Error("shell should not load"));
  const rss = await respond("/dispatches/rss.xml", DOCS, noShell, NOW);
  assert.match(rss.type, /rss/);
  assert.equal(rss.body.match(/<item>/g).length, 2);
  assert.match(rss.body, /href="https:\/\/darktierstudios.com\/games"/);
  const map = await respond("/dispatches/sitemap.xml", DOCS, noShell, NOW);
  assert.match(map.body, /dispatches\/tip</);
  assert.doesNotMatch(map.body, /draft|later/);
});

test("scripts and unsafe links are stripped from posts", async () => {
  const html = renderBody('<script>alert(1)</script><img src="/a.jpg" onerror="x()">\n\n[a](javascript:alert(1)) <iframe src="https://x"></iframe>');
  assert.doesNotMatch(html, /script|onerror|iframe/);
  assert.match(html, /<img src="\/a.jpg"/);
  const [p] = publicPosts([{ ...DOCS[0], link: "javascript:alert(1)", image: "javascript:x" }], NOW);
  assert.equal(p.link, null);
  assert.equal(p.image, null);
  // A title can't break out of the JSON-LD script tag.
  const r = await get("/dispatches/t", [{ ...DOCS[0], slug: "t", title: "</script><script>alert(1)</script>" }]);
  assert.doesNotMatch(r.body, /<script>alert/);
});

test("isShell rejects other pages", () => {
  assert.equal(isShell(SHELL), true);
  assert.equal(isShell("<h1>404</h1>"), false);
});

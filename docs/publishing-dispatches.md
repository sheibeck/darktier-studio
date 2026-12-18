# Publishing to Dispatches (the studio blog)

Dispatches is the blog at **https://darktierstudios.com/dispatches**, which shows the newest month
of posts with a year/month picker; each month has its own archive page at
`/dispatches/<year>/<month>`. Every post gets its own page at `/dispatches/<slug>`, an entry in the RSS feed at `/dispatches/rss.xml`, and the latest
five show in the Dispatches band on the homepage.

There are two ways to post. Both end up in the same feed.

| Who | How | Goes live |
|-----|-----|-----------|
| The owner | `/admin` → **Write dispatches** | Homepage right away; the post's own page and RSS entry on the next deploy |
| Scripts and contributors (e.g. the Delve, Die, Repeat weekly tips) | The posting API (below), no PR needed | Homepage right away; own page and RSS entry on the next deploy |
| Contributors who prefer git | A Markdown file in `src/data/dispatches/`, merged to `main` | On the next deploy (`npm run deploy`) |

## Posting with the API

A small Cloud Function (`functions/`) accepts posts over HTTPS and writes them to the same
Firestore `news` collection as `/admin`.

**URL:** `https://us-central1-darktierstudios-b846f.cloudfunctions.net/dispatchApi`
**Auth:** every request needs `Authorization: Bearer <DISPATCH_API_KEY>`.

| Request | Does |
|---------|------|
| `POST /` with a JSON post | Creates it. `201` with the post, its URL and a `note` on when it shows. `409` if the slug is taken. |
| `GET /<slug>` | Reads a post (including hidden ones). |
| `PATCH /<slug>` with some fields | Changes just those fields, e.g. `{"hidden": true}` to take a post down. |

JSON fields: `title` and `body` (Markdown) are required; `slug` (defaults to one made from the
title), `date` (`YYYY-MM-DD`, defaults to today in Grand Rapids), `tag`, `author`, `summary`,
`image`, `link` and `hidden` are optional and mean the same as the front-matter fields below.
Unknown fields are rejected, and errors come back as `{"error": "..."}` with a 4xx status.

```bash
curl -X POST "https://us-central1-darktierstudios-b846f.cloudfunctions.net/dispatchApi" \
  -H "Authorization: Bearer $DISPATCH_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Weekly tip: don'\''t fight the first room",
    "slug": "ddr-tip-dont-fight-the-first-room",
    "tag": "Tips",
    "author": "The Delve, Die, Repeat team",
    "summary": "Retreat is a strategy.",
    "body": "The first room is where most runs end.\n\n## When to run\n\n- Your hero rolled badly."
  }'
```

The site is static, so an API post appears in the homepage feed immediately but gets its own
`/dispatches/<slug>` page, its month archive entry and its RSS entry on the next site deploy.

### Setting up the API (one time, owner)

1. Upgrade the Firebase project to the **Blaze** (pay-as-you-go) plan; Cloud Functions require
   it. At a few posts a week this stays inside the free tier.
2. Create the key: `npx firebase functions:secrets:set DISPATCH_API_KEY` and paste a long random
   value (e.g. from `openssl rand -hex 32`). Share it only with whoever posts.
3. Deploy the function: `npm run deploy:api`.

To rotate the key, set the secret again and re-run `npm run deploy:api`.

Local test: put `DISPATCH_API_KEY=anything` in `functions/.secret.local` (git-ignored), then
`npx firebase emulators:start --only functions,firestore`; unit tests: `npm --prefix functions test`.

## Writing a post as a Markdown file

1. Create `src/data/dispatches/<slug>.md`. The file name is the URL: lowercase words joined by
   dashes, e.g. `ddr-tip-dont-fight-the-first-room.md` → `/dispatches/ddr-tip-dont-fight-the-first-room`.
   Pick a name that won't collide with another post (prefixing the series, like `ddr-tip-`, helps).
2. Start it with front matter, then the body in Markdown:

```markdown
---
title: "Weekly tip: don't fight the first room"
date: 2026-12-21
tag: Tips
author: The Delve, Die, Repeat team
summary: Retreat is a strategy. Here's when to take the stairs instead of the fight.
---

The first room is where most runs end. **Don't take every fight.**

## When to run

- Your hero rolled badly.
- The room is guarded by something with a name.

[Get Delve, Die, Repeat on Google Play](/delve-die-repeat)
```

3. Commit it on a branch, open a pull request against `main`, and ask Sterling to merge and
   deploy. The post is live once the deploy finishes.

### Front matter

| Field | Required | Notes |
|-------|----------|-------|
| `title` | yes | Quote it if it contains a colon. |
| `date` | yes | `YYYY-MM-DD`. A post dated in the future is held back and goes out with the first deploy on or after that date (Grand Rapids time). |
| `tag` | no | `News` (default), `Playtest call`, `Release` or `Tips`. Weekly tips use `Tips`. |
| `author` | no | The byline. Defaults to "Darktier Studios". |
| `summary` | no | One or two sentences for the feed card, RSS and link previews. Defaults to the start of the body. |
| `image` | no | A site path such as `/assets/dispatches/tip-12.jpg`. Put the file under `public/assets/dispatches/`. Used at the top of the post and as the share image (1200×630 looks best). |
| `link` | no | An external URL shown as "Read more ▸" at the end of the post. |
| `hidden` | no | `true` keeps the post off the site without deleting it. |

### Body

Standard Markdown: blank line between paragraphs, `##` / `###` headings (the title is already
the page's `#`), `-` lists, `**bold**`, `[links](https://…)`, and images. Link to other pages on
the site with paths like `/delve-die-repeat` or `/games`.

### Checks

The build fails with a `[dispatches]` error naming the file if the file name, `title`, `date` or
`tag` is wrong, so a broken post can't go out by accident. Run `npm run build` (or `npm run dev`
and open `/dispatches`) to preview before opening the PR.

## Code map

- `functions/index.js`, `functions/dispatch.js` — the posting API and its validation.

- `src/lib/dispatches.ts` — merges admin (Firestore `news`) posts and Markdown files, renders
  bodies, holds back future-dated posts. If both use the same slug, the admin post wins.
- `src/pages/dispatches/index.astro`, `[year]/[month].astro`, `[slug].astro`, `rss.xml.ts` — the blog pages and feed;
  `src/components/dispatches/DispatchArchive.astro` — the month listing + picker.
- `src/components/live/DispatchesLive.tsx` — the homepage band (refreshes admin posts live).

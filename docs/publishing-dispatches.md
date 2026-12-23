# Publishing to Dispatches (the studio blog)

Dispatches is the blog at **https://darktierstudios.com/dispatches**, which shows the newest month
of posts with a year/month picker; each month has its own archive page at
`/dispatches/<year>/<month>`. Every post gets its own page at `/dispatches/<slug>`, an entry in the RSS feed at `/dispatches/rss.xml`, and the latest
five show in the Dispatches band on the homepage.

Posts live in the Firestore `news` collection and the pages are rendered from it on request, so
**publishing a post never needs a site deploy**.

| Who | How | Goes live |
|-----|-----|-----------|
| The owner | `/admin` → **Write dispatches** | Within about a minute |
| Scripts and contributors (e.g. the Delve, Die, Repeat weekly tips) | The posting API (below) | Within about a minute |

A post dated in the future stays private and goes live by itself on that date (Grand Rapids time).
Edits and hidden posts also take effect within about a minute.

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
`image`, `link` and `hidden` are optional and described below.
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

### Setting up the API (one time, owner)

1. Upgrade the Firebase project to the **Blaze** (pay-as-you-go) plan; Cloud Functions require
   it. At a few posts a week this stays inside the free tier.
2. Create the key: `npx firebase functions:secrets:set DISPATCH_API_KEY` and paste a long random
   value (e.g. from `openssl rand -hex 32`). Share it only with whoever posts.
3. Deploy the function: `npm run deploy:api`.

To rotate the key, set the secret again and re-run `npm run deploy:api`.

Local test: put `DISPATCH_API_KEY=anything` in `functions/.secret.local` (git-ignored), then
`npx firebase emulators:start --only functions,firestore`; unit tests: `npm --prefix functions test`.

## Fields

| Field | Required | Notes |
|-------|----------|-------|
| `title` | yes | |
| `body` | yes | Markdown: blank line between paragraphs, `##` / `###` headings (the title is already the page's `#`), `-` lists, `**bold**`, `[links](https://…)` and images. Link to pages on this site with paths like `/delve-die-repeat`. Scripts and embeds are stripped. |
| `date` | no | `YYYY-MM-DD`. A future date schedules the post. |
| `tag` | no | `News` (default), `Playtest call`, `Release` or `Tips`. Weekly tips use `Tips`. |
| `author` | no | The byline. Defaults to "Darktier Studios". |
| `summary` | no | One or two sentences for the feed card, RSS and link previews. Defaults to the start of the body. |
| `image` | no | An `https://` URL, or a site path such as `/assets/dispatches/tip-12.jpg` (a file added to the site itself does need a deploy). Used at the top of the post and as the share image (1200×630 looks best). |
| `link` | no | An external URL shown as "Read more ▸" at the end of the post. |
| `hidden` | no | `true` keeps the post off the site without deleting it. |

## How the pages are served

Firebase Hosting sends `/dispatches` and `/dispatches/**` to the `dispatches` Cloud Function
(`rewrites` in `firebase.json`). The function reads the posts, fetches the site's page shell
(`/dispatch-shell`, an Astro page with placeholders) and returns finished HTML, so link previews
and search engines see each post's own title, description and image. Hosting caches each page for
30 seconds.

- Changes to the blog's markup, RSS or posting API: `npm run deploy:api`.
- Changes to the layout, nav or styles: the normal site deploy; the blog picks them up by itself.
- **The function must be deployed before the first site deploy that has the rewrite**, or
  `/dispatches` has nothing behind it.
- The rewrite names the function's Cloud Run service (`run`) so that the hosting-only service
  account can deploy it. The Hosting emulator sends `run` rewrites to production; to try local
  changes to the function, use the tests or its own emulator URL
  (`http://127.0.0.1:5001/<project>/us-central1/dispatches/<slug>`, with Hosting also running).
- `astro dev` doesn't serve `/dispatches`.

## Code map

- `functions/index.js` — both functions; `functions/dispatch.js` — API validation;
  `functions/blog.js` — blog pages, RSS and sitemap. Tests: `npm --prefix functions test`.
- `src/pages/dispatch-shell.astro` — the page shell and blog styles.
- `src/lib/dispatches.ts`, `src/components/live/DispatchesLive.tsx` — the homepage band.

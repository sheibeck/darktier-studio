# Quick task: EXFIL Legacy pages

Asked for by Sterling, December 26, 2026: a page for EXFIL Legacy, privacy pages and the rest, as Delve, Die, Repeat has.

## What changed
- `/exfil-legacy`, `/exfil-legacy/terms`, `/exfil-legacy/patch-notes`, `/privacy/exfil-legacy`, and an EXFIL section at `/privacy/delete-data#exfil-legacy`.
- `/privacy/apps` now names only Delve, Die, Repeat; `/privacy` links both policies.
- Vault seed entry plus `npm run add-exfil`, which creates the live Firestore entry.
- `compressHTML: true` restores spaces that Astro 7 dropped before links and bold words, site-wide.

## Going live
1. `npm run deploy`
2. `npm run add-exfil -- --apply` (see the script header), then `npm run deploy` again.

## At the Google Play release
Set `site.exfilPlay`, change the Vault entry to `pub: "play"`, add `src/data/exfil-patch-notes/1.0.0.md`, and update the home page Sitrep band.

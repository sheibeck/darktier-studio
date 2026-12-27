# Quick task: bug reports and mission results from EXFIL Legacy

Asked for by Sterling, December 27, 2026 (UTC): players should be able to report bugs into GitHub issues, as in Delve, Die, Repeat, and mission results should be collected to fix balance.

## What changed
- `exfilApi` Cloud Function (`functions/exfil.js`), `npm run exfil:results`, `docs/exfil-reports.md`.
- Privacy policy, delete-your-data page and terms say what is sent, and that both are the player's choice.

## Different from Delve, Die, Repeat
The report goes straight to GitHub instead of waiting in a database for a scheduled job, so there is no anonymous account and nothing to clean up. If GitHub can't be reached the player is told and keeps the text.

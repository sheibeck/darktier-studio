# EXFIL Legacy: bug reports and mission results

The app sends two things to the `exfilApi` Cloud Function (`functions/exfil.js`):

- **Bug reports** a player writes. Each becomes a `player-report` issue in the game's private GitHub repository, with the mission log, which can be replayed.
- **Mission results**, only from players who agreed: mission, won or lost and why, hours left, wounds, game version. Kept in the Firestore collection `exfilResults`.

Neither has a name, account or device number. The app holds no key. The function caps everyone together at 100 reports and 5,000 results a day, and one sender at 5 reports a day.

## Switching it on (one time, owner)

1. On GitHub, make a fine-grained token: Settings, Developer settings, Personal access tokens, Fine-grained tokens. Give it access to the game's repository only, with **Issues: Read and write** and nothing else.
2. Run `npm run deploy:api`. It asks for two values the first time: `EXFIL_GITHUB_TOKEN` (paste the token) and `EXFIL_REPO` (the repository, as `owner/name`). The first is kept in Google Secret Manager, the second in `functions/.env.<project>`, which git ignores.
3. Run `npm run deploy` for the privacy policy.

When the token expires, players see "our server can't take it right now" and keep their words. Set a new one with `npx firebase functions:secrets:set EXFIL_GITHUB_TOKEN`, then `npm run deploy:api`.

## Reading the results

`npm run exfil:results` prints wins and losses per mission. Settings are at the top of `scripts/exfil-results.ts`.

After each new result, the function also writes the newest 300 to its log in Google Cloud, in a line that starts with `[exfilApi] results`. Each one is day, mission, won or lost, hours left, wounds, version, reason. Whoever can read the project's logs can read them there, without access to the database. Google deletes the log after 30 days; the database keeps everything.

## Changing what is sent

Change `src/report.ts` in the game, the checks in `functions/exfil.js`, `/privacy/exfil-legacy`, `/privacy/delete-data` and the Data safety form in Play Console together. Older app versions keep sending the old fields, so keep accepting them.

## Cost

Within Google's free allowance: 2 million requests a month, 20,000 database writes a day (a result takes 2, a report 1) and 6 stored secrets.

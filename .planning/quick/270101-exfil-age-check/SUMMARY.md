# Quick task: EXFIL privacy policy, Google Play age check

January 1, 2027. EXFIL Legacy's Play build 119 asks Google Play for an age range where a law requires it, so the policy has to say so before that build goes out.

## What changed
- `src/pages/privacy/exfil-legacy.astro`: new "Age check" section, the under 13 note under "What stays on your device" and "Children", effective date January 1, 2027.
- The Data safety form and the delete-data page stay as they are: the answer never leaves the phone.

## Checks
- `npm run check` (0 errors) and `npm run build`. Not deployed: it goes live with `npm run deploy`.

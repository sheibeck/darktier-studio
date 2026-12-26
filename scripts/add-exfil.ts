/**
 * One-time catalog change for EXFIL Legacy, applied to LIVE Firestore without touching
 * any other game: games/exfil-legacy is CREATED from the committed seed entry (skipped,
 * not overwritten, if it already exists). The board game keeps its own games/exfil entry.
 *
 * Run AFTER deploying the site version that has /exfil-legacy: the Vault reads Firestore
 * live, so the entry (and its link) shows the moment this is applied. Then deploy once
 * more so the static Vault page includes it for search engines.
 *
 * Usage:
 *   Dry run (default, no writes):  npm run add-exfil
 *   Apply:  GOOGLE_APPLICATION_CREDENTIALS=./service-account.json FIREBASE_PROJECT_ID=<project-id> npm run add-exfil -- --apply
 *   Emulator: add FIRESTORE_EMULATOR_HOST=localhost:8080 (no credentials needed)
 */
import { initializeApp, getApps, cert, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { games } from "../src/data/catalog/games.ts";

const apply = process.argv.includes("--apply");
const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT;
const usingEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

if (!usingEmulator && !process.env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.FIREBASE_SERVICE_ACCOUNT) {
  console.error("Refusing to run: no Firestore target configured (set FIRESTORE_EMULATOR_HOST, GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_SERVICE_ACCOUNT).");
  process.exit(1);
}

if (!getApps().length) {
  if (usingEmulator) initializeApp({ projectId: projectId ?? "demo-darktier" });
  else if (process.env.FIREBASE_SERVICE_ACCOUNT) initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)), projectId });
  else initializeApp({ credential: applicationDefault(), projectId });
}

const db = getFirestore();
const entry = games.find((g) => g.slug === "exfil-legacy");
if (!entry) throw new Error("exfil-legacy is missing from src/data/catalog/games.ts");
const doc = Object.fromEntries(Object.entries({ hidden: false, ...entry }).filter(([, v]) => v !== undefined));

async function main(): Promise<void> {
  console.log(`${apply ? "APPLYING" : "DRY RUN"} (${usingEmulator ? "emulator" : "production"}${projectId ? `, project ${projectId}` : ""})`);

  const ref = db.collection("games").doc("exfil-legacy");
  if ((await ref.get()).exists) console.log("  - exfil-legacy already exists: leaving it untouched");
  else {
    console.log("  - create games/exfil-legacy");
    if (apply) await ref.create(doc);
  }

  console.log(apply ? "Done." : "Dry run only. Re-run with --apply to write.");
}

main().catch((err) => {
  console.error("add-exfil failed:", err);
  process.exit(1);
});

/**
 * Prints what players of EXFIL Legacy shared: wins and losses per mission.
 * Reads the `exfilResults` collection and changes nothing.
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json FIREBASE_PROJECT_ID=darktierstudios-b846f npm run exfil:results
 *
 * Add `-- "1.0.0 (98)"` for one version only. Results from the EXFIL Test app
 * (version ends in "test") are left out unless named like that. `-- --csv` prints every row instead.
 */
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const usingEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const projectId = process.env.FIREBASE_PROJECT_ID ?? (usingEmulator ? "demo-darktier" : undefined);
if (!usingEmulator && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error("Set GOOGLE_APPLICATION_CREDENTIALS and FIREBASE_PROJECT_ID (see the top of this script).");
  process.exit(1);
}
initializeApp(usingEmulator ? { projectId } : { credential: applicationDefault(), projectId });

interface Row { mission: string; won: boolean; reason: string; hoursLeft: number; wounds: number; version: string; day: string }
const args = process.argv.slice(2), version = args.find((a) => !a.startsWith("--"));
const rows = (await getFirestore().collection("exfilResults").get()).docs.map((d) => d.data() as Row)
  .filter((r) => (version ? r.version === version : !r.version.endsWith("test")));

const MISSIONS: Record<string, string> = { alpha: "Ghazni", bravo: "Uruzgan", charlie: "Nangarhar", delta: "Takar", echo: "Kandahar", foxtrot: "Helmand", golf: "Ghor", hotel: "Herat", india: "Nimruz", juliet: "Farah", kilo: "Bamyan", lima: "Zabul", mike: "Sari Pul", november: "Faryab" };
const mean = (n: number[]) => (n.length ? Math.round((n.reduce((a, b) => a + b, 0) / n.length) * 10) / 10 : "");

if (args.includes("--csv")) {
  const cols = ["day", "version", "mission", "won", "hoursLeft", "wounds", "reason"] as const;
  // A leading apostrophe keeps a spreadsheet from running a value as a formula: anyone can send a reason.
  const cell = (v: unknown) => `"${String(v).replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;
  console.log(cols.join(","));
  for (const r of rows) console.log(cols.map((c) => cell(r[c])).join(","));
} else {
  console.table(Object.entries(MISSIONS).map(([id, name]) => {
    const all = rows.filter((r) => r.mission === id), won = all.filter((r) => r.won);
    const why = new Map<string, number>();
    for (const r of all) if (!r.won) why.set(r.reason, (why.get(r.reason) ?? 0) + 1);
    const top = [...why].sort((a, b) => b[1] - a[1])[0];
    return { mission: name, played: all.length, won: won.length, "won %": all.length ? Math.round((100 * won.length) / all.length) : "", "hours left when won": mean(won.map((r) => r.hoursLeft)), "wounds": mean(all.map((r) => r.wounds)), "most often lost to": top ? `${top[0]} (${top[1]})` : "" };
  }));
}

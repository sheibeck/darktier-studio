import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequest, checkReport, checkResult, countUp, createExfilHandler, DAILY, fileIssue, issueFor, PER_SENDER, createLister, LISTED } from "../exfil.js";

const report = (more = {}) => ({ id: "a".repeat(20), text: "The door is stuck", log: "R1 start", version: "1.0.0 (98)", device: "Pixel 7", ...more });
const result = (more = {}) => ({ id: "b".repeat(20), mission: "delta", won: false, reason: "All Operators are injured.", hoursLeft: 3, wounds: 4, version: "1.0.0 (98)", ...more });

function setup({ full = false, file = async () => 1 } = {}) {
  const kept = [], filed = [];
  let clock = Date.parse("2026-12-27T10:00:00Z");
  const handle = createExfilHandler({
    count: async () => !full, keep: async (r) => void kept.push(r),
    file: async (r) => { filed.push(r); return file(r); }, now: () => clock, log: { error() {} },
  });
  const call = async (path, body, { method = "POST", ip = "1.1.1.1" } = {}) => {
    const out = { headers: {} };
    const res = { set(k, v) { out.headers[k] = v; return res; }, status(n) { out.status = n; return res; }, json(b) { out.body = b; }, send(b) { out.body = b; } };
    await handle({ path, body, method, ip }, res);
    return out;
  };
  return { call, kept, filed, later: (ms) => { clock += ms; } };
}

test("a good report and result pass; anything else is refused", () => {
  checkReport(report()); checkReport(report({ log: "", device: "" })); checkResult(result()); checkResult(result({ won: true, reason: "" }));
  for (const bad of [null, [], {}, report({ text: "  " }), report({ text: "x".repeat(2001) }), report({ email: "a@b.c" }), report({ id: "../x" }), report({ log: 5 })]) assert.throws(() => checkReport(bad), BadRequest);
  for (const bad of [result({ mission: "zulu" }), result({ won: "yes" }), result({ hoursLeft: 1.5 }), result({ wounds: 5 }), result({ name: "Bob" })]) assert.throws(() => checkResult(bad), BadRequest);
});

test("a player's text can't mention, link, inject HTML or leave the log's block", () => {
  const { title, body } = issueFor(report({ text: "@someone #12 <!-- x\nsecond | line", log: "a\n````\n@x", device: "a|b" }));
  assert.ok(!/@someone|#12|<!--/.test(title + body.split("<details>")[0]));
  assert.ok(body.includes("`````text\na\n````\n@x\n`````"));
  assert.ok(body.includes("a\\|b"));
});

test("a long log goes into comments, whole", () => {
  const log = Array.from({ length: 15000 }, (_, i) => `line ${i}`).join("\n");
  const { body, comments } = issueFor(report({ log }));
  assert.ok(body.length < 65536 && comments.length === 3 && comments.every((c) => c.length < 65536));
  assert.equal(comments.map((c) => c.split("```text\n")[1].split("\n```\n")[0]).join(""), log);
});

test("a comment that fails doesn't fail the report", async () => {
  const seen = [];
  const fetchFn = async (url) => { seen.push(url); return { ok: !url.includes("comments"), status: 500, json: async () => ({ number: 7 }) }; };
  assert.equal(await fileIssue(report({ log: "x".repeat(70000) }), { repo: "o/r", token: "t\n", fetchFn, warn() {} }), 7);
  assert.equal(seen.length, 2);
  await assert.rejects(fileIssue(report(), { repo: "o/r", token: "t", fetchFn: async () => ({ ok: false, status: 401 }) }));
});

test("the day's total starts again at midnight UTC and stops at the cap", () => {
  const now = Date.parse("2026-12-27T10:00:00Z");
  assert.deepEqual(countUp(undefined, "report", now), { day: "2026-12-27", report: 1, result: 0 });
  assert.equal(countUp({ day: "2026-12-27", report: DAILY.report, result: 0 }, "report", now), null);
  assert.equal(countUp({ day: "2026-12-26", report: DAILY.report, result: 9 }, "report", now).report, 1);
});

test("requests", async () => {
  const s = setup();
  assert.equal((await s.call("/report", null, { method: "OPTIONS" })).status, 204);
  assert.equal((await s.call("/report", null, { method: "GET" })).status, 405);
  assert.equal((await s.call("/other", {})).status, 404);
  assert.equal((await s.call("/result", result())).status, 200);
  assert.equal((await s.call("/result", {})).status, 400);
  assert.equal(s.kept.length, 1);
  await Promise.all([s.call("/report", report()), s.call("/report", report())]);
  assert.equal(s.filed.length, 1, "the same report sent twice is filed once");
  for (let i = 1; i < PER_SENDER; i++) assert.equal((await s.call("/report", report({ id: `${"c".repeat(20)}${i}` }))).status, 200);
  assert.equal((await s.call("/report", report({ id: "d".repeat(20) }))).body.error, "limit");
  assert.equal((await s.call("/report", report({ id: "d".repeat(20) }), { ip: "2.2.2.2" })).status, 200);
  s.later(86_400_001);
  assert.equal((await s.call("/report", report({ id: "e".repeat(20) }))).status, 200);
  assert.equal((await setup({ full: true }).call("/report", report())).body.error, "full");
});

test("when GitHub fails the app is told, and trying again works", async () => {
  let down = true;
  const s = setup({ file: async () => { if (down) throw new Error("GitHub answered 401"); return 1; } });
  assert.equal((await s.call("/report", report())).status, 503);
  down = false;
  assert.equal((await s.call("/report", report())).status, 200);
});

test("the log lists the newest results: read once, then kept up, without ids", async () => {
  const row = (n, won = true) => ({ day: "2027-01-0" + n, mission: "alpha", won, reason: won ? "" : "The clock", hoursLeft: 3, wounds: 1, version: "1.0.0 (112)" });
  const lines = [], stored = [row(2), row(1)];
  let loads = 0;
  const list = createLister({ load: async () => (loads++, [...stored]), log: { log: (...a) => lines.push(a), warn: (...a) => lines.push(a) } });
  await list(stored[0]);
  await list(row(3, false));
  assert.equal(loads, 1);
  assert.equal(lines[0][0], "[exfilApi] results");
  assert.deepEqual(JSON.parse(lines[0][1]).map((r) => r[0]), ["2027-01-01", "2027-01-02"]);
  assert.deepEqual(JSON.parse(lines[1][1])[2], ["2027-01-03", "alpha", "lost", 3, 1, "1.0.0 (112)", "The clock"]);
  for (let i = 0; i < LISTED + 5; i++) await list(row(4));
  assert.equal(JSON.parse(lines.at(-1)[1]).length, LISTED);
});

test("a list that can't be made never fails the result", async () => {
  const warned = [];
  await createLister({ load: async () => { throw new Error("down"); }, log: { log() {}, warn: (...a) => warned.push(a) } })({});
  assert.equal(warned.length, 1);
});

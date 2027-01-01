// What EXFIL Legacy may send, checked and put into shape. No network and no
// database here, so all of it can be tested; index.js does the rest.
//
//   POST /report  { id, text, log, version, device }       → a GitHub issue
//   POST /result  { id, mission, won, reason, hoursLeft, wounds, version }
//
// The app has no key: anyone could call this, so every field has a type and a
// limit, unknown fields are refused, and there is a cap per day for everyone
// together. Nothing here says who the player is.

export const MISSIONS = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel", "india", "juliet", "kilo", "lima", "mike", "november"];
export const DAILY = { report: 100, result: 5000 };
export const PER_SENDER = 5; // reports in a day
export const LABEL = "player-report";
const CHUNK = 60_000; // GitHub takes 65,536 characters in an issue or a comment
const DAY = 86_400_000;

export class BadRequest extends Error {}

const text = (max, min = 1) => (v) => typeof v === "string" && v.trim().length >= min && v.length <= max;
const whole = (max) => (v) => Number.isInteger(v) && v >= 0 && v <= max;
const id = (v) => typeof v === "string" && /^[A-Za-z0-9-]{16,40}$/.test(v);

const REPORT = { id, text: text(2000), log: text(170_000, 0), version: text(40), device: text(300, 0) };
const RESULT = {
  id,
  mission: (v) => MISSIONS.includes(v),
  won: (v) => typeof v === "boolean",
  reason: text(200, 0),
  hoursLeft: whole(48),
  wounds: whole(4),
  version: text(40),
};

function check(shape, body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new BadRequest("Send a JSON object");
  const extra = Object.keys(body).find((k) => !Object.hasOwn(shape, k));
  if (extra) throw new BadRequest("Unknown field");
  for (const [k, ok] of Object.entries(shape)) if (!ok(body[k])) throw new BadRequest(`Missing or wrong: ${k}`);
  return body;
}
export const checkReport = (body) => check(REPORT, body);
export const checkResult = (body) => check(RESULT, body);

/** No mentions, issue links or HTML from a player's text. */
const plain = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/[@#]/g, (c) => `${c}\u200d`);
/** A code block that the text inside can't close. */
function fence(s) {
  const ticks = "`".repeat(Math.max(3, ...(s.match(/`+/g) || []).map((t) => t.length + 1)));
  return `${ticks}text\n${s}\n${ticks}`;
}

/** The issue, and comments for the part of a long log that doesn't fit. The log is never cut: it can be replayed. */
export function issueFor(report) {
  const first = plain(report.text.trim().split(/\r?\n/)[0].replace(/\s+/g, " "));
  const parts = [];
  for (let i = 0; i < report.log.length; i += CHUNK) parts.push(report.log.slice(i, i + CHUNK));
  const row = (k, v) => `| ${k} | ${plain(v.replace(/\s+/g, " ")).replace(/\|/g, "\\|") || "not given"} |`;
  const head = [
    report.text.trim().split(/\r?\n/).map((l) => `> ${plain(l)}`).join("\n"),
    `| | |\n|---|---|\n${row("Version", report.version)}\n${row("Device", report.device)}`,
  ];
  const wrap = (s, i) => `<details><summary>Mission log${parts.length > 1 ? `, part ${i + 1} of ${parts.length}` : ""}</summary>\n\n${fence(s)}\n\n</details>`;
  if (parts.length === 1 && parts[0].length < CHUNK - 8000) head.push(wrap(parts[0], 0));
  else if (parts.length) head.push("The mission log is in the comments.");
  else head.push("No mission log.");
  return {
    title: `[Player] ${first.length > 70 ? `${first.slice(0, 69)}…` : first}`,
    body: head.join("\n\n"),
    comments: head.at(-1).startsWith("The mission log is") ? parts.map(wrap) : [],
  };
}

/** Files the report. Throws only while no issue exists yet, so a second try never makes a second issue. */
export async function fileIssue(report, { repo, token, fetchFn = fetch, warn = console.warn }) {
  const post = async (path, body) => {
    const res = await fetchFn(`https://api.github.com/repos/${repo}/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token.trim()}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "darktier-functions",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    return res.json();
  };
  const { title, body, comments } = issueFor(report);
  const { number } = await post("issues", { title, body, labels: [LABEL] });
  try {
    for (const c of comments) await post(`issues/${number}/comments`, { body: c });
  } catch (err) {
    warn("[exfilApi] part of a log is missing on issue", number, err.message);
  }
  return number;
}

/** The running count for today, one up, or null when the day is full. `was` is the stored count. */
export function countUp(was, kind, now) {
  const day = new Date(now).toISOString().slice(0, 10);
  const c = was?.day === day ? was : { day, report: 0, result: 0 };
  return c[kind] >= DAILY[kind] ? null : { day, report: c.report, result: c.result, [kind]: c[kind] + 1 };
}

/** Remembers, in memory only, how often each address sent a report in the last day, and which reports are done or on their way. */
export function createDesk() {
  const sent = new Map();
  const filed = new Map();
  return {
    allowed(sender, now) {
      for (const [k, times] of sent) {
        const left = times.filter((t) => now - t < DAY);
        if (left.length) sent.set(k, left);
        else sent.delete(k);
      }
      return (sent.get(sender) || []).length < PER_SENDER;
    },
    noteSent(sender, now) {
      sent.set(sender, [...(sent.get(sender) || []), now]);
    },
    /** Runs `file` once per report id; the same report sent again gets the first answer. */
    once(reportId, file) {
      if (!filed.has(reportId)) {
        if (filed.size > 500) filed.delete(filed.keys().next().value);
        const p = file();
        filed.set(reportId, p);
        p.catch(() => filed.delete(reportId));
      }
      return filed.get(reportId);
    },
    has: (reportId) => filed.has(reportId),
  };
}

export const LISTED = 300; // about 50 KB, and a log entry can hold 256 KB

/**
 * Writes the newest shared results to the function's log after each new one, so they can be read without access to the
 * database. The list is read from the database once per instance and kept up in memory. It is sorted by day and mission,
 * and has no ids. A failure here never fails the result, which is stored already.
 */
export function createLister({ load, log = console }) {
  let rows = null;
  return async (row) => {
    try {
      if (rows) rows = [row, ...rows].slice(0, LISTED);
      else rows = await load(LISTED); // has the new one in it
      const list = rows.map((r) => [r.day, r.mission, r.won ? "won" : "lost", r.hoursLeft, r.wounds, r.version, r.reason]);
      log.log("[exfilApi] results", JSON.stringify(list.sort((a, b) => (a.join() < b.join() ? -1 : 1))));
    } catch (err) {
      log.warn("[exfilApi] results not listed", err.message);
    }
  };
}

/** The whole of exfilApi without Firebase. `count(kind)` books one in the day's total; `keep(result)` stores a result. */
export function createExfilHandler({ desk = createDesk(), count, keep, file, now = Date.now, log = console }) {
  return async (req, res) => {
    // The app's page has its own origin on the phone, and there is no cookie or key to protect.
    res.set("Access-Control-Allow-Origin", "*");
    if (req.method === "OPTIONS") {
      res.set("Access-Control-Allow-Methods", "POST").set("Access-Control-Allow-Headers", "Content-Type").set("Access-Control-Max-Age", "3600");
      res.status(204).send("");
      return;
    }
    const answer = (status, error) => res.status(status).json(error ? { error } : { ok: true });
    const kind = { "/report": "report", "/result": "result" }[req.path.replace(/\/$/, "")];
    if (!kind) return answer(404, "not-found");
    if (req.method !== "POST") return answer(405, "post-only");
    try {
      if (kind === "result") {
        const r = checkResult(req.body);
        if (!(await count(kind))) return answer(429, "full");
        await keep(r);
        return answer(200);
      }
      const r = checkReport(req.body);
      if (!desk.has(r.id)) {
        if (!desk.allowed(req.ip, now())) return answer(429, "limit");
        if (!(await count(kind))) return answer(429, "full");
      }
      await desk.once(r.id, async () => {
        const n = await file(r);
        desk.noteSent(req.ip, now());
        return n;
      });
      return answer(200);
    } catch (err) {
      if (err instanceof BadRequest) return answer(400, err.message);
      log.error("[exfilApi]", err.message);
      return answer(503, "try-later");
    }
  };
}

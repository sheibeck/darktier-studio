// Two functions for the Dispatches blog, and one for the EXFIL Legacy app:
//
//   dispatches   serves /dispatches/** (pages, RSS, sitemap) from Firestore, via
//                the Hosting rewrite in firebase.json. Rendering is in blog.js.
//   dispatchApi  the posting API, described below.
//   exfilApi     takes bug reports and mission results from the app (exfil.js,
//                docs/exfil-reports.md).
//
// Posting API: lets scripts and contributors (e.g. the Delve, Die,
// Repeat weekly tips) post to the blog without admin access or a PR.
//
//   POST  /            create a post          → 201 { slug, url, live }
//   GET   /<slug>      read a post (incl. hidden)
//   PATCH /<slug>      change some fields     → 200
//
// Every request needs `Authorization: Bearer <DISPATCH_API_KEY>` (a Firebase
// secret). Posts are written to the Firestore `news` collection, the same one
// the /admin editor uses, so they are live on the site within about a minute.
// Full docs:
// docs/publishing-dispatches.md.

import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";
import { SITE, isShell, respond } from "./blog.js";
import { countUp, createExfilHandler, createLister, fileIssue } from "./exfil.js";
import { ApiError, authorized, newSlug, parsePath, todayISO, validatePost } from "./dispatch.js";

initializeApp();
const db = getFirestore();
const apiKey = defineSecret("DISPATCH_API_KEY");

/** Plain-English status of a post, returned with every response. */
function status(data) {
  if (data.hidden) return "Hidden: not shown anywhere on the site.";
  if (data.date > todayISO()) return `Scheduled: goes live by itself on ${data.date} (Grand Rapids time).`;
  return "Live. The blog, RSS and homepage pick it up within about a minute.";
}

function summary(slug, data) {
  return {
    slug,
    ...data,
    url: `${SITE}/dispatches/${slug}`,
    note: status(data),
  };
}

export const dispatchApi = onRequest(
  { secrets: [apiKey], cors: false, maxInstances: 2, timeoutSeconds: 30, memory: "256MiB" },
  async (req, res) => {
    try {
      if (!authorized(req.get("authorization"), apiKey.value())) {
        throw new ApiError(401, "Missing or wrong API key");
      }
      const { slug } = parsePath(req.path);
      const col = db.collection("news");

      if (req.method === "POST" && !slug) {
        const fields = validatePost(req.body);
        const id = newSlug(req.body, fields.title);
        const doc = { slug: id, ...fields, link: fields.link ?? null, order: 0 };
        try {
          await col.doc(id).create(doc);
        } catch (err) {
          if (err?.code === 6) throw new ApiError(409, `A post with slug "${id}" already exists; PATCH /${id} to change it, or send a different "slug"`);
          throw err;
        }
        res.status(201).json(summary(id, doc));
        return;
      }

      if (slug && req.method === "GET") {
        const snap = await col.doc(slug).get();
        if (!snap.exists) throw new ApiError(404, `No post "${slug}"`);
        res.json(summary(slug, snap.data()));
        return;
      }

      if (slug && req.method === "PATCH") {
        const fields = validatePost(req.body, { partial: true });
        if (!Object.keys(fields).length) throw new ApiError(400, "Nothing to change");
        const ref = col.doc(slug);
        const updated = await db.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists) throw new ApiError(404, `No post "${slug}"`);
          tx.update(ref, fields);
          return { ...snap.data(), ...fields };
        });
        res.json(summary(slug, updated));
        return;
      }

      res.set("Allow", slug ? "GET, PATCH" : "POST");
      throw new ApiError(405, `${req.method} isn't supported here`);
    } catch (err) {
      if (err instanceof ApiError) {
        res.status(err.status).json({ error: err.message });
      } else {
        console.error("[dispatchApi]", err);
        res.status(500).json({ error: "Server error" });
      }
    }
  },
);

// ---------------------------------------------------------------- blog pages

/** Keep a value for `ms`; if a refresh fails, keep serving the last good one. */
function cached(ms, load) {
  let value;
  let at = 0;
  return async () => {
    if (value !== undefined && Date.now() - at < ms) return value;
    try {
      value = await load();
      at = Date.now();
    } catch (err) {
      if (value === undefined) throw err;
      console.warn("[dispatches] refresh failed, serving the last copy:", err);
    }
    return value;
  };
}

const getPosts = cached(20_000, async () => (await db.collection("news").get()).docs.map((d) => d.data()));

// The page shell comes from the deployed site, so it always has the current
// nav, footer and stylesheet. Short-lived, because a deploy renames the CSS.
const SHELL_ORIGIN = process.env.FUNCTIONS_EMULATOR === "true" ? "http://127.0.0.1:5000" : SITE;
const getShell = cached(30_000, async () => {
  const res = await fetch(`${SHELL_ORIGIN}/dispatch-shell`, { signal: AbortSignal.timeout(8000) });
  const html = await res.text();
  if (!res.ok || !isShell(html)) throw new Error(`No page shell at ${SHELL_ORIGIN}/dispatch-shell (HTTP ${res.status})`);
  return html;
});

export const dispatches = onRequest(
  { invoker: "public", maxInstances: 5, timeoutSeconds: 30, memory: "256MiB" },
  async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.set("Allow", "GET, HEAD").status(405).send("Method not allowed");
      return;
    }
    try {
      const { status, type, body } = await respond(req.path, await getPosts(), getShell);
      // Hosting's CDN keeps each page briefly, so most visits never reach this function.
      res.set("Cache-Control", status === 200 ? "public, max-age=30, s-maxage=30" : "public, max-age=0, s-maxage=10");
      res.status(status).type(type).send(body);
    } catch (err) {
      console.error("[dispatches]", err);
      res.set("Cache-Control", "no-store").set("Retry-After", "30");
      res.status(503).type("text/plain").send("The dispatches are briefly unavailable. Please try again in a minute.");
    }
  },
);

// ---------------------------------------------------------------- EXFIL Legacy

const exfilToken = defineSecret("EXFIL_GITHUB_TOKEN");
const exfilRepo = defineString("EXFIL_REPO", { description: "The GitHub repository that gets the EXFIL bug reports, as owner/name" });

/** Books one in today's total. False when the day is full. */
const countExfil = (kind) =>
  db.runTransaction(async (tx) => {
    const ref = db.doc("exfilLimits/today");
    const next = countUp((await tx.get(ref)).data(), kind, Date.now());
    if (next) tx.set(ref, next);
    return Boolean(next);
  });

const listResults = createLister({
  load: async (max) => (await db.collection("exfilResults").orderBy("day", "desc").limit(max).get()).docs.map((d) => d.data()),
});

/** Stored under the id the app made for it, so a result sent twice counts once. */
async function keepResult({ id, ...result }) {
  const row = { ...result, day: todayISO() };
  try {
    await db.doc(`exfilResults/${id}`).create(row);
  } catch (err) {
    if (err?.code === 6) return;
    throw err;
  }
  await listResults(row);
}

// One instance, because the limit per sender is only in its memory: no address is stored.
export const exfilApi = onRequest(
  { invoker: "public", secrets: [exfilToken], cors: false, maxInstances: 1, timeoutSeconds: 60, memory: "256MiB" },
  createExfilHandler({
    count: countExfil,
    keep: keepResult,
    file: (report) => fileIssue(report, { repo: exfilRepo.value(), token: exfilToken.value() }),
  }),
);

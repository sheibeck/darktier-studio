// Dispatches posting API: lets scripts and contributors (e.g. the Delve, Die,
// Repeat weekly tips) post to the blog without admin access or a PR.
//
//   POST  /            create a post          → 201 { slug, url, live }
//   GET   /<slug>      read a post (incl. hidden)
//   PATCH /<slug>      change some fields     → 200
//
// Every request needs `Authorization: Bearer <DISPATCH_API_KEY>` (a Firebase
// secret). Posts are written to the Firestore `news` collection, the same one
// the /admin editor uses, so they show on the homepage right away and get their
// own /dispatches/<slug> page on the next deploy. Full docs:
// docs/publishing-dispatches.md.

import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { ApiError, authorized, newSlug, parsePath, todayISO, validatePost } from "./dispatch.js";

initializeApp();
const db = getFirestore();
const apiKey = defineSecret("DISPATCH_API_KEY");
const SITE = "https://darktierstudios.com";

/** Plain-English status of a post, returned with every response. */
function status(data) {
  if (data.hidden) return "Hidden: not shown anywhere on the site.";
  if (data.date > todayISO()) return `Scheduled: held back until ${data.date}, then goes out with the first site deploy on or after that date.`;
  // Its own page exists only after the next deploy (the site is static).
  return "Shows in the homepage feed now. Its own page and RSS entry appear after the next site deploy.";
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

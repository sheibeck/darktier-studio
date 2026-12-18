// Pure request handling for the Dispatches posting API: validation, slugs and
// routing. No Firebase imports here, so it's unit-testable with `node --test`.
//
// Mirrors the NewsPost shape in src/lib/types.ts and the rules the site's
// build applies to Markdown posts (src/lib/dispatches.ts).

import { timingSafeEqual } from "node:crypto";

export const TAGS = ["News", "Playtest call", "Release", "Tips"];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Max lengths, generous but bounded so a bad script can't write a novel. */
const LIMITS = { title: 200, author: 120, summary: 600, body: 100_000, image: 500, link: 1000, slug: 100 };

/** Fields a client may set. Anything else in the request is rejected. */
const FIELDS = ["slug", "title", "date", "tag", "author", "summary", "body", "image", "link", "hidden"];

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Today as YYYY-MM-DD in the studio's time zone (Grand Rapids). */
export function todayISO(now = new Date()) {
  return now.toLocaleDateString("en-CA", { timeZone: "America/Detroit" });
}

export function slugify(s) {
  return String(s)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, LIMITS.slug)
    .replace(/-+$/g, "");
}

/** Constant-time check of an `Authorization: Bearer <key>` header. */
export function authorized(header, key) {
  if (!key) return false;
  const m = /^Bearer\s+(.+)$/i.exec(header ?? "");
  if (!m) return false;
  const a = Buffer.from(m[1].trim());
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

function text(input, key, { required = false } = {}) {
  const v = input[key];
  if (v === undefined || v === null || v === "") {
    if (required) throw new ApiError(400, `"${key}" is required`);
    return null;
  }
  if (typeof v !== "string") throw new ApiError(400, `"${key}" must be a string`);
  const s = v.trim();
  if (required && !s) throw new ApiError(400, `"${key}" is required`);
  if (s.length > LIMITS[key]) throw new ApiError(400, `"${key}" is longer than ${LIMITS[key]} characters`);
  return s || null;
}

/**
 * Validate a post. `partial` (for PATCH) only checks the fields present.
 * Returns the Firestore fields to write.
 */
export function validatePost(input, { partial = false, now } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(400, "Send a JSON object");
  }
  const unknown = Object.keys(input).filter((k) => !FIELDS.includes(k));
  if (unknown.length) {
    throw new ApiError(400, `Unknown field(s): ${unknown.join(", ")}. Allowed: ${FIELDS.join(", ")}`);
  }
  const has = (k) => !partial || k in input;
  const out = {};

  if (has("title")) out.title = text(input, "title", { required: true });
  if (has("body")) out.body = text(input, "body", { required: true });

  if (has("date")) {
    const date = text(input, "date") ?? (partial ? null : todayISO(now));
    if (date === null) throw new ApiError(400, `"date" can't be empty`);
    if (!DATE_RE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
      throw new ApiError(400, `"date" must be YYYY-MM-DD`);
    }
    out.date = date;
  }
  if (has("tag")) {
    const tag = text(input, "tag") ?? "News";
    if (!TAGS.includes(tag)) throw new ApiError(400, `"tag" must be one of: ${TAGS.join(", ")}`);
    out.tag = tag;
  }
  for (const k of ["author", "summary"]) if (has(k)) out[k] = text(input, k);
  if (has("image")) {
    const image = text(input, "image");
    if (image && !image.startsWith("/") && !image.startsWith("https://")) {
      throw new ApiError(400, `"image" must be a site path like /assets/... or an https:// URL`);
    }
    out.image = image;
  }
  if (has("link")) {
    const link = text(input, "link");
    if (link && !/^https?:\/\//.test(link)) throw new ApiError(400, `"link" must be an http(s) URL`);
    out.link = link;
  }
  if (has("hidden")) {
    if (input.hidden !== undefined && typeof input.hidden !== "boolean") {
      throw new ApiError(400, `"hidden" must be true or false`);
    }
    out.hidden = input.hidden ?? false;
  }
  return out;
}

/** Slug for a new post: the given one (validated) or one made from the title. */
export function newSlug(input, title) {
  if (input.slug !== undefined && input.slug !== null && input.slug !== "") {
    if (typeof input.slug !== "string" || !SLUG_RE.test(input.slug) || input.slug.length > LIMITS.slug) {
      throw new ApiError(400, `"slug" must be lowercase words joined by dashes`);
    }
    return input.slug;
  }
  const slug = slugify(title);
  if (!slug) throw new ApiError(400, `Couldn't make a slug from the title; send "slug"`);
  return slug;
}

/**
 * Route a request path to a slug. Accepts the function's own paths
 * ("/", "/<slug>") and the same under "/api/dispatches" if it's ever fronted
 * by a Hosting rewrite.
 */
export function parsePath(path) {
  const rest = String(path || "/").replace(/^\/api\/dispatches(?=\/|$)/, "").replace(/^\/+|\/+$/g, "");
  if (!rest) return { slug: null };
  if (rest.includes("/") || !SLUG_RE.test(rest)) throw new ApiError(404, "Not found");
  return { slug: rest };
}

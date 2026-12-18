import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiError, authorized, newSlug, parsePath, slugify, todayISO, validatePost } from "../dispatch.js";

const NOW = new Date("2026-12-19T03:00:00Z"); // still Dec 18 in Grand Rapids

test("todayISO uses Grand Rapids time", () => {
  assert.equal(todayISO(NOW), "2026-12-18");
});

test("authorized: bearer key, constant-time, rejects missing/wrong/empty", () => {
  assert.equal(authorized("Bearer s3cret", "s3cret"), true);
  assert.equal(authorized("bearer   s3cret ", "s3cret"), true);
  assert.equal(authorized("Bearer nope", "s3cret"), false);
  assert.equal(authorized("s3cret", "s3cret"), false);
  assert.equal(authorized(undefined, "s3cret"), false);
  assert.equal(authorized("Bearer ", ""), false);
});

test("validatePost: defaults date, tag, hidden", () => {
  const p = validatePost({ title: " Hi ", body: "Text" }, { now: NOW });
  assert.deepEqual(p, { title: "Hi", body: "Text", date: "2026-12-18", tag: "News", author: null, summary: null, image: null, link: null, hidden: false });
});

test("validatePost: rejects bad input", () => {
  const bad = [
    [{ body: "x" }, /title/],
    [{ title: "t" }, /body/],
    [{ title: "t", body: "b", tag: "Gossip" }, /tag/],
    [{ title: "t", body: "b", date: "12/18/2026" }, /date/],
    [{ title: "t", body: "b", link: "javascript:alert(1)" }, /link/],
    [{ title: "t", body: "b", image: "http://x/y.png" }, /image/],
    [{ title: "t", body: "b", hidden: "yes" }, /hidden/],
    [{ title: "t", body: "b", order: 5 }, /Unknown field/],
    [{ title: "x".repeat(201), body: "b" }, /longer/],
    [[], /JSON object/],
  ];
  for (const [input, re] of bad) {
    assert.throws(() => validatePost(input, { now: NOW }), (e) => e instanceof ApiError && e.status === 400 && re.test(e.message));
  }
});

test("validatePost partial: only fields present", () => {
  assert.deepEqual(validatePost({ hidden: true }, { partial: true }), { hidden: true });
  assert.throws(() => validatePost({ title: "" }, { partial: true }), /title/);
});

test("slugs", () => {
  assert.equal(slugify("Weekly tip: Don't fight the first room!"), "weekly-tip-dont-fight-the-first-room");
  assert.equal(slugify("Café déjà vu"), "cafe-deja-vu");
  assert.equal(newSlug({}, "Hello World"), "hello-world");
  assert.equal(newSlug({ slug: "ddr-tip-1" }, "x"), "ddr-tip-1");
  assert.throws(() => newSlug({ slug: "Bad Slug" }, "x"), /slug/);
  assert.throws(() => newSlug({}, "!!!"), /slug/);
});

test("parsePath", () => {
  assert.deepEqual(parsePath("/"), { slug: null });
  assert.deepEqual(parsePath(""), { slug: null });
  assert.deepEqual(parsePath("/ddr-tip-1"), { slug: "ddr-tip-1" });
  assert.deepEqual(parsePath("/api/dispatches"), { slug: null });
  assert.deepEqual(parsePath("/api/dispatches/ddr-tip-1/"), { slug: "ddr-tip-1" });
  assert.throws(() => parsePath("/a/b"), /Not found/);
});

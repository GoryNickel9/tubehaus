// node tests/test_dearrow.mjs
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";

const events = new EventTarget();
globalThis.addEventListener = events.addEventListener.bind(events);
globalThis.dispatchEvent = events.dispatchEvent.bind(events);
globalThis.MutationObserver = class { observe() {} };
const title = { textContent: "Original", title: "Original", getAttribute(k) { return this[k]; } };
const image = { src: "/original.jpg", getAttribute(k) { return this[k]; } };
const card = {
  dataset: { vid: "dQw4w9WgXcQ" }, isConnected: true, classList: new Set(),
  matches: () => false, querySelector: s => s === ".t" ? title : image,
};
card.classList.contains = () => false;
const body = { querySelectorAll: () => [card] };
globalThis.document = { documentElement: {}, body, ...body };
let calls = 0, data = {};
globalThis.fetch = async url => {
  if (url.startsWith("/api/")) return Response.json({});
  assert.equal(url, "https://sponsor.ajay.app/api/branding/5f6b");
  if (++calls === 1) return new Response("", { status: 503 });
  return Response.json(data);
};
const { branding, initDeArrow, pickBranding } = await import("../web/y/dearrow.js");
const { settings } = await import("../web/y/util.js");
const id = card.dataset.vid;
assert.deepEqual(await Promise.all([branding(id), branding(id)]), [null, null]);
assert.equal(calls, 2);
assert.equal(pickBranding({ titles: [{ original: true, votes: 1 }, { title: "Ignored", votes: 0 }] }), null);
initDeArrow();
await tick();
assert.equal(title.textContent, "Original");
assert.equal(image.src, "/original.jpg");

const now = Date.now();
Date.now = () => now + 16 * 60 * 1000;
data[id] = { titles: [{ title: "The >iPhone", votes: 0 }], thumbnails: [{ timestamp: 0, locked: true }] };
settings.dearrow = false;
settings.dearrow = true;
await tick();
assert.equal(calls, 3);
assert.equal(title.textContent, "The iPhone");
assert.equal(image.src, "/api/p/yt/dathumb?v=dQw4w9WgXcQ&t=0");
settings.dearrowThumbs = false;
await tick();
assert.equal(title.textContent, "The iPhone");
assert.equal(image.src, "/original.jpg");
settings.dearrowThumbs = true;
await tick();
image.onerror();
assert.equal(image.src, "/original.jpg");
settings.dearrow = true;
settings.dearrow = false;
await tick();
assert.equal(title.textContent, "Original");
assert.equal(title.title, "Original");
assert.equal(image.src, "/original.jpg");
console.log("dearrow: ok");

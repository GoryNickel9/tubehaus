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
settings.daFallback = "original";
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

// A rejected thumbnail must leave the original in place until the 720p frame is ready.
let frame = null, size = 160;
image.after = node => { frame = node; };
globalThis.Image = class {
  classList = new Set();
  constructor() { this.naturalWidth = size; this.naturalHeight = size * 9 / 16; }
  async decode() {}
  remove() { frame = null; }
};
card.dataset.daLength = "120";
settings.daFallback = "random";
settings.dearrow = true;
await tick();
image.onerror();
await tick();
assert.equal(image.src, "/original.jpg");
assert.equal(frame, null);
size = 1280;
settings.daService = "off";
await tick();
assert.equal(frame.src, "/api/p/yt/daframe?v=dQw4w9WgXcQ&t=0");
settings.dearrow = false;
assert.equal(frame, null);
assert.equal(image.src, "/original.jpg");
settings.daService = "all";
settings.dearrow = true;
await tick();
assert.equal(frame, null);
image.onerror();
await tick();
assert.equal(frame.naturalWidth, 1280);
assert(frame.classList.has("ld"), "a decoded frame must be visible with imgfx enabled");
settings.dearrow = false;

const { remoteThumb, preferences } = await import("../web/y/dearrow.js");
assert.equal(remoteThumb(id, 1, { daService:"off" }, false), null);
assert.equal(remoteThumb(id, 1, { daService:"lists" }, true), null);
assert.equal(remoteThumb(id, 1, { daService:"lists", daThumbServer:"https://cdn.example" }, false), "https://cdn.example/api/v1/getThumbnail?videoID=dQw4w9WgXcQ&time=1");
globalThis.sessionStorage = { getItem: () => "1" };
assert.equal(preferences(), false);
settings.daPrivateVotes = true;
assert.equal(preferences(), true);

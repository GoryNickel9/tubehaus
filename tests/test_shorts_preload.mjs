// node tests/test_shorts_preload.mjs
import assert from "node:assert/strict";
import { shortResolution, shortVariants, ShortPreloads, ShortLookahead } from "../web/y/shorts-preload.js";

assert.equal(shortResolution({ width: 1080, height: 1920 }), 1080);
assert.equal(shortResolution({ width: 1920, height: 1080 }), 1080);
assert.equal(shortResolution({ width: 608, height: 1080 }), 608);
assert.equal(shortResolution({ width: 2160, height: 3840 }), 2160);
assert.equal(shortResolution({ height: 720 }), 720);


// A high-bitrate 480p file must not displace a 1080p track. Preserve audio choices.
const variants = [
  { video: { width: 480, height: 854 }, bandwidth: 6000000 },
  { video: { width: 720, height: 1280 }, bandwidth: 4000000 },
  { video: { width: 1080, height: 1920 }, bandwidth: 3000000 },
  { video: { width: 1080, height: 1920 }, bandwidth: 2500000 },
  { video: { width: 2160, height: 3840 }, bandwidth: 9000000 },
];
assert.deepEqual(shortVariants(variants, 1080), variants.slice(2, 4));
assert.deepEqual(shortVariants(variants, 720), [variants[1]]);
assert.deepEqual(shortVariants(variants.slice(0, 2), 1080), [variants[1]]);
assert.deepEqual(shortVariants([{ audio: {} }], 1080), [{ audio: {} }]);

const tick = () => new Promise((resolve) => setImmediate(resolve));
const info = async () => ({ adaptiveFormats: [{}] });
const calls = [];
const player = {
  getConfiguration: () => ({ abrFactory: () => ({ setVariants(v) { this.variants = v; } }), abr: { restrictions: {} }, streaming: { segmentPrefetchLimit: 6 } }),
  async preload(url, start, type, config) {
    const manager = {
      url, start, type, config, destroyed: 0,
      async waitForFinish() {},
      async destroy() { this.destroyed++; },
    };
    calls.push(manager);
    return manager;
  },
};

{
  const a = new ShortPreloads(info);
  a.warm(player, ["next"], 1080, 1, "it");
  await tick();
  const first = calls.pop();
  assert.equal(first.config.preferredAudioLanguage, "it");
  a.warm(player, ["next"], 1080, 1, "");
  await tick();
  assert.equal(first.destroyed, 1);
  assert.equal(calls.pop().config.preferredAudioLanguage, "");
  a.clear();
}

const q = new ShortPreloads(info);
q.warm(player, ["a", "a", "b", "c"], 1080);
q.warm(player, ["a", "b"], 1080);
await tick();
assert.deepEqual(calls.map((m) => m.url), ["/api/p/dash/a.mpd", "/api/p/dash/b.mpd"]);
for (const m of calls) {
  assert.equal(m.start, 0);
  assert.equal(m.type, "application/dash+xml");
  assert.equal(m.config.abr.restrictions.maxHeight, 1080);
  assert.equal(m.config.abr.useNetworkInformation, false);
  assert.equal(m.config.streaming.segmentPrefetchLimit, 1);
  const abr = m.config.abrFactory();
  abr.setVariants(variants);
  assert.deepEqual(abr.variants, variants.slice(2, 4));
}
assert.equal(q.take("a", player, 1080), calls[0]);
assert.equal(q.take("a", player, 1080), null);
q.warm(player, ["b", "c"], 1080);
await tick();
assert.equal(calls.length, 3);  // slide forward, reuse b
q.retain(["c"]);
assert.equal(calls[1].destroyed, 1);
assert.equal(q.take("c", player, 720), null);
assert.equal(calls[2].destroyed, 1);
q.warm(player, ["d"], 720);
await tick();
assert.equal(calls[3].config.abr.restrictions.maxHeight, 720);
q.warm(player, ["d"], 480);
await tick();
assert.equal(calls[3].destroyed, 1);
assert.equal(calls[4].config.abr.restrictions.maxHeight, 480);
q.clear();
assert.equal(calls[4].destroyed, 1);
assert.equal(calls[0].destroyed, 0);  // Shaka owns the consumed manager

// A swipe can happen before either the metadata or the preload handle arrives.
q.warm(player, ["e"], 1080);
q.clear();
await tick();
assert.equal(calls.length, 5);
let resolveHandle;
const slow = { ...player, preload: () => new Promise((resolve) => { resolveHandle = resolve; }) };
q.warm(slow, ["f"], 1080);
await tick();
assert.equal(q.take("f", slow, 1080), null);
resolveHandle(await player.preload("late"));
await tick();
assert.equal(calls.at(-1).destroyed, 1);

const live = new ShortPreloads(async () => ({ liveNow: true, adaptiveFormats: [{}] }));
live.warm(player, ["live"], 1080);
await tick();
assert.equal(calls.length, 6);
const failed = { ...player, async preload() {
  const m = await player.preload("bad");
  m.waitForFinish = async () => { throw Error("unavailable"); };
  return m;
} };
q.warm(failed, ["g"], 1080);
await tick();
assert.equal(q.take("g", failed, 1080), null);
assert.equal(calls.at(-1).destroyed, 1);
q.warm({}, ["h"], 1080);
assert.equal(q.take("h", {}, 1080), null);
// Fast swipes alone are insufficient. Verify latency evidence, direction,
// cooldown, slow links, data saver and return to normal speed.
const policy = new ShortLookahead();
policy.visit(0, 0);
assert.equal(policy.depth(0), 2);
policy.visit(1, 1200);
policy.visit(2, 2500);
assert.equal(policy.depth(2500), 2);
policy.sample(750, 2600);
assert.equal(policy.depth(2600), 3);
policy.visit(3, 3800);
assert.equal(policy.depth(3800), 4);
assert.equal(policy.depth(3800, { effectiveType: "3g" }), 1);
assert.equal(policy.depth(3800, { downlink: 1.5 }), 1);
assert.equal(policy.depth(3800, { saveData: true }), 0);
assert.equal(policy.depth(3800, undefined, true), 0);
assert.equal(policy.depth(8400), 2);
policy.visit(4, 8500);
assert.equal(policy.depth(8500), 2);
policy.visit(3, 8600);
assert.equal(policy.depth(8600), 2);
policy.sample(3500, 9000);
assert.equal(policy.depth(9001), 1);
policy.sample(440, 9200);
policy.visit(4, 9600);
assert.equal(policy.depth(9600), 1);
assert.equal(policy.depth(25000), 1);   // no idle retries
policy.visit(5, 25001);
assert.equal(policy.depth(25001), 2);
policy.slow(25500);
assert.equal(policy.depth(25501), 1);

const fast = new ShortLookahead();
for (let i = 0; i <= 14; i++) {
  fast.visit(i, i * 1200);
  fast.sample(500, i * 1200 + 500);
  assert.equal(fast.depth(i * 1200 + 500), Math.max(2, Math.min(10, i + 1)));
}
assert.equal(fast.depth(18000, { saveData: true }), 0);
assert.equal(fast.depth(18000, { downlink: 0.8 }), 1);
assert.equal(fast.depth(22000), 2);
fast.visit(13, 22500);
assert.equal(fast.depth(22501), 2);

// Only two managers prepare at a time, even at depth ten. Dropping to one
// cancels skipped work, and taking a queued entry must not make it run later.
let running = 0, peak = 0;
const order = [], finish = [];
const delayed = { ...player, async preload(url) {
  order.push(url.split("/").pop());
  peak = Math.max(peak, ++running);
  let done;
  const ready = new Promise((resolve) => { done = resolve; });
  finish.push(() => { running--; done(); });
  return { waitForFinish: () => ready, async destroy() { done(); } };
} };
const timings = [];
const adaptive = new ShortPreloads(info, (ms) => timings.push(ms));
adaptive.warm(delayed, [..."abcdefghijkl"], 1080, 99);
await tick();
assert.deepEqual(order, ["a.mpd", "b.mpd"]);
assert.equal(adaptive.entries.size, 10);
finish[1]();
await tick();
assert.deepEqual(order, ["a.mpd", "b.mpd", "c.mpd"]);
adaptive.retain(["a", "b", "c", "d"]);
finish[0]();
await tick();
assert.equal(order.length, 3);  // pause while switching
adaptive.warm(delayed, ["a", "b", "c", "d"], 1080, 4);
await tick();
assert.equal(order[3], "d.mpd");
finish[2]();
finish[3]();
await tick();
assert.equal(peak, 2);
assert.equal(timings.length, 4);
adaptive.warm(delayed, ["a", "b", "c", "d"], 1080, 1);
assert.deepEqual([...adaptive.entries.keys()], ["a"]);
adaptive.warm(delayed, ["a", "b"], 1080, 0);
assert.equal(adaptive.entries.size, 0);
adaptive.warm(delayed, ["v", "w", "x", "y"], 1080, 4);
await tick();
assert.equal(adaptive.take("x", delayed, 1080), null);
adaptive.clear();
await tick();
assert.equal(order.length, 6);
assert.equal(timings.length, 4);
console.log("Shorts preload tests passed");

import assert from "node:assert/strict";
import { takeoutPayload } from "../web/y/takeout-history.js";

const a = "aaaaaaaaaaa", b = "bbbbbbbbbbb";
const url = (id) => "https://www.youtube.com/watch?v=" + id;
const cell = (href) => `<div class="content-cell body-1"><a href="${href}">Video</a></div>`;
const text = cell(url(a)).repeat(20000) + cell("https://www.youtube.com/post/" + b) + cell(url(b));
const data = takeoutPayload(text, true);
assert.equal(data.takeoutIds, a + b);
assert.ok(!data.text.includes(b));
assert.equal(takeoutPayload(text, false).takeoutIds, undefined);
const json = JSON.stringify([...Array(20000).fill({ titleUrl: url(a) }), { titleUrl: url(b) }]);
const result = takeoutPayload(json, true);
assert.equal(result.takeoutIds, a + b);
assert.equal(JSON.parse(result.text).length, 20000);
assert.deepEqual(takeoutPayload("subscriptions", true), { text: "subscriptions" });
assert.equal(takeoutPayload(cell("https://example.org/watch?v=" + b), true).takeoutIds, undefined);
console.log("Takeout Home ID import: ok");

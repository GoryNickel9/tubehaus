import assert from "node:assert/strict";
import { preferredAudio } from "../web/y/audio-choice.js";

const original = { lang: "en", orig: true };
const dubbed = { lang: "it" };
const description = { lang: "it", desc: true };
const tracks = [original, description, dubbed];
assert.equal(preferredAudio(tracks, "it-IT"), dubbed);
assert.equal(preferredAudio(tracks, ""), original);
assert.equal(preferredAudio(tracks, "fr"), original);
assert.equal(preferredAudio([original, description], "it"), original);
assert.equal(preferredAudio([original], "it"), original);
assert.equal(preferredAudio([], "it"), undefined);
console.log("Audio choice: ok");

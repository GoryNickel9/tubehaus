// node tests/test_settings_nav.mjs
import assert from "node:assert/strict";
import { setupSettingsNav } from "../web/y/settings-nav.js";

const ids = ["look", "play", "dearrow"];
const cards = ids.map((sx) => ({ dataset: { sx } }));
const nav = {
  children: ids.map((go) => ({
    dataset: { go },
    classList: { toggle(name, value) { this[name] = value; } },
    setAttribute(name, value) { this[name] = value; },
    scrollIntoView() {},
    closest() { return this; },
  })),
};
const page = { querySelector: () => nav, querySelectorAll: () => cards };
const history = { state: { k: "route" }, replaceState(state) { this.state = state; } };
globalThis.window = { history, location: { hash: "" }, scrollTo() {} };

function assertOnly(id) {
  assert.deepEqual(cards.filter((card) => !card.hidden).map((card) => card.dataset.sx), [id]);
  for (const button of nav.children) {
    assert.equal(button.classList.on, button.dataset.go === id);
    assert.equal(button["aria-pressed"], String(button.dataset.go === id));
  }
}

setupSettingsNav(page);
assertOnly("look");
for (const target of nav.children) {
  nav.onclick({ target });
  assertOnly(target.dataset.go);
}
assert.deepEqual(history.state, { k: "route", settingsCategory: "dearrow" });
setupSettingsNav(page);
assertOnly("dearrow");
// A previously available category (e.g. Cast on a private server) can disappear.
history.state.settingsCategory = "cast";
setupSettingsNav(page);
assertOnly("look");
history.state = null;
window.location.hash = "#sx-play";
setupSettingsNav(page);
assertOnly("play");

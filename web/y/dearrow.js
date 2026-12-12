// DeArrow (dearrow.ajay.app, by the people behind SponsorBlock): titles and thumbnails that its users
// chose instead of the clickbait ones. Like SponsorBlock, only the first 4 characters of the video ID's
// hash leave the browser; DeArrow answers with every video under that prefix. The chosen thumbnails are
// frames DeArrow's server cuts: those come through this server (/api/p/yt/dathumb), so DeArrow sees the
// server and not the viewer. Cards are changed in place as they appear, the original title kept as a tooltip.
import { settings } from "./util.js";
import { $t } from "./i18n.js";
import { sha256Prefix } from "./sha256.js";

const byPrefix = new Map();   // hash prefix -> shared request and expiry
const applied = new WeakMap();
let running = 0;
const waiting = [];

// a few requests at a time: a page of 40 cards must not open 40 connections at once
function limited(fn) {
  return new Promise((ok) => {
    const go = () => { running++; fn().then(ok, () => ok(null)).finally(() => { running--; waiting.shift()?.(); }); };
    running < 4 ? go() : waiting.push(go);
  });
}

// DeArrow marks a word to keep as written with ">" ("the >iPhone"): that mark is not for showing
const clean = (s) => String(s || "").replace(/(^|\s)>(?=\S)/g, "$1").trim();

/** the title and thumbnail time DeArrow's users settled on, or null when they kept the original */
export function pickBranding(b) {
  if (!b) return null;
  const ok = (x) => x && (x.locked || x.votes >= 0);
  const t = (b.titles || []).find(ok), th = (b.thumbnails || []).find(ok);
  const title = t && !t.original ? clean(t.title) : "";
  const time = th && !th.original && typeof th.timestamp === "number" && th.timestamp >= 0 ? th.timestamp : null;
  return title || time != null ? { title, time } : null;
}

async function fetchPrefix(p) {
  const r = await fetch(`https://sponsor.ajay.app/api/branding/${p}`, { referrerPolicy: "no-referrer" });
  if (r.status === 404) return {};
  if (!r.ok) return null;
  const data = await r.json();
  return data && typeof data === "object" && !Array.isArray(data) ? data : null;
}

export async function branding(id) {
  const p = sha256Prefix(id);
  // New uploads often have no votes yet. Avoid keeping that answer for the whole session.
  const now = Date.now();
  if (byPrefix.size > 400) {
    for (const [key, entry] of byPrefix) if (entry.expires <= now) byPrefix.delete(key);
  }
  let entry = byPrefix.get(p);
  if (!entry || entry.expires <= now) {
    const pending = limited(() => fetchPrefix(p)).then(async (data) => {
      if (data) return data;
      await new Promise((resolve) => setTimeout(resolve, 750));
      return limited(() => fetchPrefix(p));
    });
    entry = { pending, expires: now + 15 * 60 * 1000 };
    byPrefix.set(p, entry);
  }
  const all = await entry.pending;
  if (!all && byPrefix.get(p) === entry) byPrefix.delete(p);
  return pickBranding(all?.[id]);
}

function restore(node) {
  const state = applied.get(node);
  if (!state) return;
  applied.delete(node);
  const { t, text, tooltip, img, src } = state;
  if (t) {
    t.textContent = text;
    if (tooltip == null) t.removeAttribute("title");
    else t.title = tooltip;
  }
  if (img) {
    img.onerror = null;
    img.src = src;
  }
}

function want(node) {
  const id = node.dataset.vid || node.dataset.daVid;
  if (!settings.dearrow || !/^[\w-]{11}$/.test(id || "") || applied.has(node)) return;
  const state = {};
  applied.set(node, state);
  branding(id).then((b) => {
    if (applied.get(node) !== state) return;
    if (!node.isConnected || !b) return applied.delete(node);
    const t = node.matches("[data-da-vid]") ? node : node.querySelector(".t");
    if (b.title && t) {
      Object.assign(state, { t, text: t.textContent, tooltip: t.getAttribute("title") });
      t.textContent = b.title;
      t.title = $t("원래 제목: {0}", state.text);
    }
    const img = node.querySelector(":scope > .th img");
    if (b.time != null && img && settings.dearrowThumbs && !node.classList.contains("short")) {
      Object.assign(state, { img, src: img.getAttribute("src") });
      img.onerror = () => { img.onerror = null; img.src = state.src; };
      img.src = `/api/p/yt/dathumb?v=${encodeURIComponent(id)}&t=${+b.time.toFixed(3)}`;
    }
  }).catch(() => { if (applied.get(node) === state) restore(node); });
}

const SEL = ".card[data-vid], [data-da-vid]";
function scan(root) {
  if (root.matches?.(SEL)) want(root);
  root.querySelectorAll?.(SEL).forEach(want);
}

export function initDeArrow() {
  addEventListener("settings", ({ detail }) => {
    if (detail !== "dearrow" && detail !== "dearrowThumbs") return;
    document.querySelectorAll(SEL).forEach((node) => { restore(node); want(node); });
  });
  new MutationObserver((ms) => {
    if (!settings.dearrow) return;
    for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) scan(n);
  }).observe(document.body, { childList: true, subtree: true });
  if (settings.dearrow) scan(document.body);
}

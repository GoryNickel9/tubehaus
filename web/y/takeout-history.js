// Keep the newest detailed entries. Older Takeout views only need an ID for Home.
// Pack fixed-width IDs to avoid sending large HTML pages or an array of metadata.
const DETAILS = 20000;
const idFromUrl = /^https?:\/\/(?:(?:www|music|m)\.)?youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})(?:[&#]|$)/;
export function takeoutPayload(text, extend) {
  const ids = new Set();
  const add = (url) => {
    const id = idFromUrl.exec(url)?.[1];
    if (id) ids.add(id);
  };
  const payload = (small) => ids.size ? { text: small, takeoutIds: [...ids].join("") } : { text: small };
  if (/^\s*\[/.test(text)) {
    try {
      const a = JSON.parse(text);
      if (Array.isArray(a) && a[0]?.titleUrl !== undefined) {
        if (extend) for (const v of a) add(v?.titleUrl);
        return payload(JSON.stringify(a.slice(0, DETAILS)));
      }
    } catch { }
    return { text };
  }
  if (!text.includes('<div class="content-cell') || !text.includes("youtube.com/watch?v=")) return { text };
  const out = [];
  let pos = 0;
  while (extend || out.length < DETAILS) {
    const i = text.indexOf('<div class="content-cell', pos);
    if (i < 0) break;
    const k = text.indexOf("</div>", i);
    if (k < 0) break;
    pos = k + 6;
    const cell = text.slice(i, pos);
    const link = cell.match(/href="([^"]+)"/)?.[1];
    if (!link || !idFromUrl.test(link)) continue;
    if (extend) add(link);
    if (out.length < DETAILS) out.push(cell);
  }
  return out.length ? payload("<html><body>" + out.join(" ") + "</body></html>") : { text };
}

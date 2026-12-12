import { dialog, player } from "./core.js";
import { settings, esc, local, toast } from "./util.js";
import { suggestions, refreshDeArrow, label as l, dataHost, voteKey, channelKey, preferences, showingOriginal, toggleOriginal, remoteThumb } from "./dearrow.js";
import { categories, rememberChoice } from "./dearrow-policy.js";
import { categoryName } from "./dearrow-settings.js";

function voter(host) {
  const key = "yt.dearrow.identity." + host;
  let id = localStorage.getItem(key);
  if (!id) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = 64 | (bytes[6] & 15);
    bytes[8] = 128 | (bytes[8] & 63);
    id = Array.from(bytes, (b,i) => ([4,6,8,10].includes(i) ? "-" : "") + b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(key, id);
  }
  return id;
}

export async function openDeArrow(v) {
  if (!/^[\w-]{11}$/.test(v.id)) return;
  const host = dataHost(), current = () => player.info?.videoId === v.id;
  const len = +v.len || (current() && player.video.duration) || 0;
  const { box, close } = dialog('<div class="dh"><b>DeArrow</b><button data-close>✕</button></div><p></p>', { cls: "da-panel" });
  box.querySelector("p").textContent = v.title;
  const data = await suggestions(v.id);
  if (!box.isConnected || host !== dataHost()) return;
  function button(text, click, parent = box) {
    const b = document.createElement("button");
    b.textContent = text; b.onclick = click; parent.append(b);
  }
  function line(text) {
    const row = document.createElement("div");
    row.className = "da-line";
    const span = document.createElement("span");
    span.textContent = text; row.append(span); box.append(row);
    return row;
  }
  button(showingOriginal(v.id) ? l("Mostra DeArrow","Show DeArrow") : l("Mostra originale","Show original"), () => { toggleOriginal(v.id); close(); });
  if (v.authorId) {
    const select = document.createElement("select");
    for (const [k,name] of [["",l("Come nelle impostazioni","Follow settings")],["off",l("Disattiva","Off")],
      ["titles",l("Solo titoli","Titles only")],["thumbs",l("Solo miniature","Thumbnails only")]]) select.add(new Option(name,k));
    select.value = local.get(channelKey(v.authorId), "");
    select.onchange = () => { local.set(channelKey(v.authorId), select.value); refreshDeArrow(); };
    line(v.author || l("Canale","Channel")).append(select);
  }
  if (preferences() && local.get(voteKey(v.id), null)) button(l("Dimentica le mie scelte","Forget my choices"), () => {
    localStorage.removeItem("yt." + voteKey(v.id)); refreshDeArrow(v.id); close();
  });
  const status = document.createElement("p");
  status.setAttribute("role","status");
  box.append(status);
  let busy = false;
  async function send(change, downvote, description) {
    if (busy || dataHost() !== host) return;
    if (!confirm(l("Inviare a ", "Send to ") + host + "?\n" + v.id + " · " + (downvote ? "− " : "+ ") + description +
      "\n" + l("Verranno inviati l’ID del video e il tuo identificativo di voto.", "This shares the video ID and your voter ID."))) return;
    busy = true;
    try {
      const body = { ...change, downvote, videoID:v.id, userID:voter(host), userAgent:"BaldedduTV/1.0.8" };
      if (change.categories) body.title = v.title;
      else {
        body.autoLock = false;
        if (len > 0 && Number.isFinite(len)) body.videoDuration = len;
      }
      const r = await fetch(host + (change.categories ? "/api/casual" : "/api/branding"), {
        method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body),
        credentials:"omit", redirect:"error", referrerPolicy:"no-referrer",
      });
      if (!r.ok) throw Error("HTTP " + r.status);
      if (preferences() && !change.categories && host === dataHost()) {
        const key = voteKey(v.id);
        local.set(key, rememberChoice(local.get(key, {}), change, downvote));
      }
      refreshDeArrow(v.id,true);
      close(); toast(l("Voto inviato","Vote sent"));
    } catch (e) { status.textContent = l("Invio non riuscito. ","Could not submit. ") + e.message; status.scrollIntoView({block:"nearest"}); }
    finally { busy = false; }
  }
  function candidate(description, change, existing = true) {
    const row = line(description);
    button("+1", () => send(change,false,description),row);
    if (existing) button("−1", () => send(change,true,description),row);
    return row;
  }
  const original = l("Originale","Original");
  const titles = Array.isArray(data?.titles) ? data.titles.slice(0,20) : [];
  const thumbs = Array.isArray(data?.thumbnails) ? data.thumbnails.slice(0,20) : [];
  if (!titles.some(t => t.original)) candidate(original + " · " + v.title, { title:{ title:v.title, original:true } },false);
  for (const t of titles) if (t.title) candidate(t.votes + " · " + t.title, { title:{ title:t.title, original:!!t.original } });
  if (!thumbs.some(t => t.original)) candidate(l("Miniatura originale","Original thumbnail"), { thumbnail:{ original:true } },false);
  for (const t of thumbs) {
    if (!t.original && !Number.isFinite(t.timestamp)) continue;
    const desc = t.original ? original : t.timestamp.toFixed(2) + " s";
    const row = candidate(t.votes + " · " + desc, { thumbnail:t.original ? { original:true } : { original:false, timestamp:t.timestamp } });
    const url = !t.original && remoteThumb(v.id,t.timestamp);
    if (url) {
      const img = new Image(); img.width = 80; img.alt = desc; img.referrerPolicy = "no-referrer"; img.loading = "lazy"; img.src = url;
      row.prepend(img);
    }
  }
  const form = document.createElement("div");
  form.innerHTML = '<input maxlength="110" placeholder="' + l("Proponi un titolo","Suggest a title") + '"><input type="number" step="0.001" min="0" placeholder="' +
    l("Fotogramma in secondi","Frame in seconds") + '">';
  box.append(form);
  const [title, time] = form.querySelectorAll("input");
  if (current()) button(l("Istante corrente","Current time"), () => { if (current()) time.value = player.video.currentTime.toFixed(3); },form);
  button(l("Invia proposta","Submit suggestion"), () => {
    const change = {}, text = title.value.trim();
    if (text) change.title = { title:text, original:false };
    if (time.value !== "") {
      const sec = time.valueAsNumber;
      if (!Number.isFinite(sec) || sec < 0 || sec >= 1000000 || (len && sec >= len)) return toast(l("Tempo non valido","Invalid timestamp"));
      change.thumbnail = { timestamp:sec, original:false };
    }
    if (change.title || change.thumbnail) send(change,false,text + " " + time.value);
  },form);
  const details = document.createElement("details");
  details.innerHTML = '<summary>Casual</summary>';
  box.append(details);
  for (const c of categories) details.append(candidate(categoryName(c), { categories:[c] }));
  box.insertAdjacentHTML("beforeend", '<p><a target="_blank" rel="noopener" href="https://wiki.sponsor.ajay.app/w/DeArrow/Guidelines">' + esc(l("Linee guida di DeArrow","DeArrow guidelines")) + '</a></p>');
}

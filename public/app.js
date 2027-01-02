import { initLyrics } from "/lyrics.js";
import { initMic } from "/mic.js";
import { SOURCE_NAMES, sourceOf, loadSource, createPlayer } from "/players.js";

const $ = (id) => document.getElementById(id);
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const PLAY = "M8 5v14l11-7z", PAUSE = "M6 5h4v14H6zM14 5h4v14h-4z";
const NEXT = "M4 6h10v2H4zM4 11h10v2H4zM4 16h6v2H4zM16 12v8l6-4z", BIN = "M6.400 5 5 6.400 10.600 12 5 17.600 6.400 19 12 13.400 17.600 19 19 17.600 13.400 12 19 6.400 17.600 5 12 10.600z", PLUS = "M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z";
// "/mini" adalah halaman kosong untuk pemutar di jendela picture in picture. YouTube menolak
// pemutar yang dipasang langsung di jendela itu karena alamat asalnya tidak terkirim (error 153).
const mini = location.pathname === "/mini";
if (mini) { document.body.className = "mini"; if (window.top === window) location.replace("/"); }
const GRIP = "M9 4h2v2H9zM13 4h2v2h-2zM9 9h2v2H9zM13 9h2v2h-2zM9 14h2v2H9zM13 14h2v2h-2zM9 19h2v2H9zM13 19h2v2h-2z", UP = "M12 5l7 7-1.400 1.400L13 8.800V19h-2V8.800l-4.600 4.600L5 12z", DOWN = "M12 19l-7-7 1.400-1.400L11 15.200V5h2v10.200l4.600-4.600L19 12z";
let room = location.pathname.match(/^\/r\/([a-z0-9]{6,24})\/?$/)?.[1];

let id = store.get("pb-id");
if (!id) { id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join(""); store.set("pb-id", id); }

let publicUrl = location.origin, host = { win: window, box: $("screen") }, slot = null, kind = "", failed = null, lead = 0, sought = 0;
let showVideo = store.get("pb-video") !== "off";
let S = null, ws = null, offset = 0, name = "", newRoom, retry = 0, canSearch = false, lastPeople = [];
let player = null, ready = false, loadedPlay = null, seenCue = null, seeking = false, volTouched = 0, wake = null;

// ---------- halaman awal ----------
if (mini) {
  // tidak ada yang ditampilkan; pemutar dipasang oleh halaman utama
} else if (!room) home();
else {
  $("join").hidden = false;
  $("name").value = store.get("pb-name") || "";
  // Klik "Masuk" juga memberi browser izin untuk membunyikan suara.
  $("joinForm").onsubmit = (e) => { e.preventDefault(); if ($("name").value.trim()) enter(room, $("name").value.trim()); };
}
addEventListener("popstate", () => location.reload());

/** Masuk tanpa memuat ulang halaman, supaya klik di daftar ruang sekaligus menjadi izin membunyikan suara. */
function enter(code, who, info) {
  room = code; name = who; newRoom = info;
  store.set("pb-name", name); store.set("pb-last", room);
  if (location.pathname !== "/r/" + room) history.pushState(null, "", "/r/" + room);
  $("home").hidden = $("join").hidden = true; $("app").hidden = false;
  scrollTo(0, 0);
  connect();
  fetch("/api/config").then((r) => r.json()).then((c) => {
    canSearch = c.search; publicUrl = c.publicUrl || publicUrl;
    $("ytlink").hidden = canSearch;
  }).catch(() => {});
}

function home() {
  $("home").hidden = false;
  $("myName").value = store.get("pb-name") || "";
  const go = (code, info) => {
    const who = $("myName").value.trim();
    if (who) return enter(code, who, info);
    $("homeMsg").textContent = "Isi nama kamu dulu, supaya orang lain tahu siapa yang masuk."; $("homeMsg").hidden = false;
    $("myName").focus();
  };
  $("myName").oninput = () => { $("homeMsg").hidden = true; };
  $("newRoom").onsubmit = (e) => {
    e.preventDefault();
    const abc = "abcdefghijkmnpqrstuvwxyz23456789";
    go([...crypto.getRandomValues(new Uint8Array(12))].map((b) => abc[b % abc.length]).join(""), { name: $("roomName").value.trim(), listed: $("roomListed").checked });
  };
  const last = store.get("pb-last");
  if (last && /^[a-z0-9]{6,24}$/.test(last)) { $("last").href = "/r/" + last; $("last").textContent = "Kembali ke ruang terakhir"; $("last").hidden = false; }
  let shown = "";
  const load = async () => {
    if (room || document.hidden) return;
    let rooms;
    try { rooms = (await (await fetch("/api/rooms")).json()).rooms; } catch {}
    if (!rooms) { if (!shown) $("noRooms").textContent = "Daftar ruang belum bisa dimuat. Mencoba lagi."; return; }
    const key = JSON.stringify(rooms);
    if (key === shown) return;
    shown = key;
    const had = $("rooms").contains(document.activeElement) && document.activeElement.dataset.code;
    $("rooms").replaceChildren(...rooms.map((r) => {
      const b = el("button", { type: "button", className: "dev", onclick: () => go(r.code) },
        el("span", {}, el("b", { textContent: r.name }), el("small", { textContent: `${r.people} orang` + (r.title ? `, ${r.playing ? "memutar" : "dijeda:"} ${r.title}` : ", belum ada lagu") })), el("span", { className: "go", textContent: "Masuk" }));
      b.dataset.code = r.code;
      return el("li", {}, b);
    }));
    if (had) [...$("rooms").querySelectorAll("button")].find((b) => b.dataset.code === had)?.focus();
    $("noRooms").textContent = "Belum ada ruang yang aktif. Buat yang pertama di bawah.";
    $("noRooms").hidden = rooms.length > 0;
  };
  load(); setInterval(load, 4000);
  document.addEventListener("visibilitychange", load);
}

/** Misalnya "iPhone, Safari", supaya perangkat dengan nama orang yang sama bisa dibedakan. */
function deviceName() {
  const ua = navigator.userAgent, find = (list) => list.find(([re]) => re.test(ua))?.[1];
  const os = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1 ? "iPad" : find([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Macintosh/, "Mac"], [/Windows/, "Windows"], [/CrOS/, "Chromebook"], [/Linux/, "Linux"]]);
  const app = find([[/Edg/, "Edge"], [/OPR/, "Opera"], [/SamsungBrowser/, "Samsung Internet"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]]);
  return [os, app].filter(Boolean).join(", ");
}

// ---------- koneksi ----------
function connect() {
  ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/${room}`);
  const mine = ws;
  ws.onopen = () => { retry = 0; $("offline").hidden = true; send({ t: "hello", id, name, device: deviceName(), room: newRoom });
    for (const wait of [0, 400, 900, 1600, 2500]) setTimeout(() => send({ t: "ping", c: Date.now() }), wait);
  };
  ws.onmessage = (e) => { if (mine === ws) receive(JSON.parse(e.data)); };
  ws.onclose = () => {
    if (mine !== ws) return;
    $("offline").hidden = false;
    setTimeout(connect, Math.min(15000, 1000 * 2 ** retry++));
  };
}
const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
// Menjaga koneksi tetap hidup, dan menemukan koneksi yang diam-diam putus.
let pongAt = 0, best = { rtt: Infinity, at: 0 };
setInterval(() => {
  if (ws?.readyState !== 1) return;
  if (pongAt && Date.now() - pongAt > 100000) { pongAt = 0; return ws.close(); }
  send({ t: "ping", c: Date.now() });
}, 30000);

function receive(m) {
  if (m.t === "pong") {
    // Jam ruang dihitung dari balasan tercepat, karena balasan yang lambat membuat tebakannya meleset.
    const now = pongAt = Date.now(), rtt = now - m.c;
    if (rtt <= best.rtt * 1.2 || now - best.at > 3e5) { best = { rtt: Math.min(rtt, now - best.at > 3e5 ? rtt : best.rtt), at: now }; offset = m.now + rtt / 2 - now; }
    return;
  }
  if (m.t === "state") {
    if (!S && best.rtt === Infinity) offset = m.now - Date.now();
    S = m.state; render(); drive(); lyrics.update();
    if (m.note) toast(m.note);
  }
  if (m.t === "sound" && S && loud()) soundOn();
  if (m.t === "people") { lastPeople = m.people; renderPeople(); if (S) render(); mic.update(); }
  lyrics.receive(m);
  mic.receive(m);
  if (m.t === "error") toast(m.text);
  if (m.t === "added") {
    $("addBtn").disabled = false;
    $("addMsg").textContent = m.ok ? "" : m.text;
    if (m.ok && isLink($("q").value.trim())) { $("q").value = ""; $("q").oninput(); }
  }
}

// ---------- tampilan ----------
function el(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; }
const svg = (d) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); const p = document.createElementNS(s.namespaceURI, "path"); p.setAttribute("d", d); s.append(p); return s; };
const iconBtn = (d, label, onclick) => { const b = el("button", { type: "button", className: "icon", title: label, onclick }, svg(d)); b.setAttribute("aria-label", label); return b; };
const thumb = (x, size = "mqdefault") => (sourceOf(x.videoId) === "yt" ? `https://i.ytimg.com/vi/${x.videoId}/${size}.jpg` : x.art || "/icon.svg");
/** Layar ini menampilkan video tanpa suara, mengikuti perangkat utama. */
/** Perangkat ini dicentang untuk bersuara. */
const loud = () => S.isMain || S.sounds;
/** Yang benar-benar diputar: lagunya, atau versi karaokenya. */
const playId = (c) => (S.karaoke && c.kv) || c.videoId;
const follows = () => { const c = current(); return !!c && !loud() && showVideo && sourceOf(c.videoId) === "yt" && failed !== S.playId; };
const hasPlayer = () => !!current() && (S.isMain || (S.sounds && failed !== S.playId) || follows());
const mmss = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
const current = () => S?.queue.find((x) => x.uid === S.current);
const position = () => { const p = S.playing ? S.pos + (Date.now() + offset - S.at) / 1000 : S.pos; return S.dur ? Math.min(p, S.dur) : p; };

let toastTimer;
function toast(text) { $("toast").textContent = text; $("toast").hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $("toast").hidden = true; }, 3500); }

function renderPeople() { $("people").textContent = `${lastPeople.length} orang: ${lastPeople.map((p) => p.name).join(", ")}`; $("people").title = lastPeople.map((p) => p.name).join(", "); renderDevices(); }

/** Daftar perangkat di ruang ini. Yang dipilih menjadi satu-satunya sumber suara. */
let deviceKey = "";
function renderDevices() {
  const key = S?.me + JSON.stringify(lastPeople);
  if (!S || key === deviceKey) return;
  deviceKey = key;
  const had = $("devList").contains(document.activeElement) && document.activeElement.dataset.pid;
  $("devList").replaceChildren(...lastPeople.map((p) => {
    const info = [p.device, p.pid === S.me && "perangkat ini"].filter(Boolean).join(", ");
    const box = el("input", { type: "checkbox", checked: p.out, onchange: () => send({ t: "speaker", pid: p.pid, on: box.checked }) });
    box.dataset.pid = p.pid;
    const li = el("li", { className: p.out ? "dev on" : "dev" }, el("label", {}, box, el("span", {}, el("b", { textContent: p.name }), el("small", { textContent: info }))));
    if (!p.out || lastPeople.filter((x) => x.out).length > 1) {
      const only = el("button", { type: "button", textContent: "Hanya ini", onclick: () => send({ t: "use", pid: p.pid }) });
      only.setAttribute("aria-label", `Hanya bunyikan di ${p.name}`);
      li.append(only);
    }
    return li;
  }));
  if (had) ([...$("devList").querySelectorAll("input")].find((b) => b.dataset.pid === had) || $("pick")).focus();
}
function showDevices(on) {
  const inside = $("devices").contains(document.activeElement);
  $("devices").hidden = !on; $("pick").setAttribute("aria-expanded", on);
  if (!on && inside) $("pick").focus();
  if (on) $("devices").scrollIntoView({ block: "nearest" });
}

// ---------- ubah urutan antrean ----------
let drag = null, moving = null, dragged = 0;
function move(uid, before) {
  const item = S.queue.find((x) => x.uid === uid), rest = S.queue.filter((x) => x !== item);
  const to = before === null ? rest.length : rest.findIndex((x) => x.uid === before);
  if (item && to >= 0 && S.queue.indexOf(item) !== to) {
    rest.splice(to, 0, item);
    S.queue = rest; // langsung tampil di sini, tanpa menunggu jawaban server
    send({ t: "move", uid, before });
  }
  render();
}
let nudged = false;
function nudge(uid, dir) {
  const i = S.queue.findIndex((x) => x.uid === uid);
  if (i < 0 || !S.queue[i + dir]) return;
  nudged = true;
  move(uid, S.queue[dir < 0 ? i - 1 : i + 2]?.uid ?? null);
  nudged = false;
}
/** Letak kursor di dalam isi daftar, tidak terpengaruh gulungan daftar maupun halaman. */
const inList = (y) => y - $("queue").getBoundingClientRect().top + $("queue").scrollTop;
function grab(e, li) {
  dragged = 0;
  if (e.button || drag) return;
  const rows = [...$("queue").children].map((n) => { const r = n.getBoundingClientRect(); return { n, uid: n.dataset.uid, top: inList(r.top), h: r.height }; });
  const from = rows.findIndex((r) => r.n === li);
  if (from < 0) return;
  drag = { li, rows, from, to: from, me: rows[from], y0: inList(e.clientY), y: e.clientY, id: e.pointerId, on: false };
  e.currentTarget.setPointerCapture(e.pointerId);
}
function dragTo() {
  const d = drag, last = d.rows.at(-1);
  const dy = Math.max(d.rows[0].top - d.me.top, Math.min(last.top + last.h - d.me.h - d.me.top, inList(d.y) - d.y0));
  if (!d.on) {
    if (Math.abs(dy) < 5) return;
    d.on = true;
    d.li.classList.add("drag"); $("queue").classList.add("sorting");
    requestAnimationFrame(edge);
  }
  // Baris lain bergeser begitu tepi baris yang dibawa melewati tengahnya.
  const top = d.me.top + dy;
  d.to = d.from;
  d.rows.forEach((r, i) => {
    if (i === d.from) return;
    const mid = r.top + r.h / 2, shift = i > d.from && top + d.me.h > mid ? -1 : i < d.from && top < mid ? 1 : 0;
    d.to -= shift;
    r.n.style.transform = shift ? `translateY(${shift * d.me.h}px)` : "";
  });
  d.li.style.transform = `translateY(${dy}px)`;
}
/** Gulir daftar (atau halaman, bila tepi daftar di luar layar) saat lagu dibawa ke tepi. */
function edge() {
  if (!drag?.on) return;
  const q = $("queue"), r = q.getBoundingClientRect(), foot = document.querySelector("footer").getBoundingClientRect().top;
  const high = Math.max(r.top, 0) + 24, low = Math.min(r.bottom, foot) - 24;
  const v = drag.y < high ? drag.y - high : drag.y > low ? drag.y - low : 0;
  if (v) {
    const by = Math.sign(v) * Math.min(12, 2 + Math.abs(v) / 4), was = q.scrollTop;
    q.scrollTop += by;
    if (q.scrollTop === was && (v < 0 ? r.top < 0 : r.bottom > foot)) scrollBy(0, by);
    dragTo();
  }
  requestAnimationFrame(edge);
}
function drop(ok) {
  const d = drag;
  if (!d) return;
  drag = null;
  if (d.on) dragged = Date.now();
  $("queue").classList.remove("sorting");
  queueKey = ""; // gambar ulang, termasuk perubahan dari orang lain selama lagu dibawa
  if (!d.on || !ok || d.to === d.from) return render();
  move(d.me.uid, d.rows.filter((r) => r !== d.me)[d.to]?.uid ?? null);
}
addEventListener("pointermove", (e) => { if (drag?.id === e.pointerId) { drag.y = e.clientY; dragTo(); } });
addEventListener("pointerup", (e) => { if (drag?.id === e.pointerId) drop(true); });
addEventListener("pointercancel", (e) => { if (drag?.id === e.pointerId) drop(false); });
addEventListener("keydown", (e) => { if (e.key === "Escape") drop(false); });
function grip(x, li) {
  const b = iconBtn(GRIP, `Pindahkan: ${x.title}`, () => {
    if (Date.now() - dragged < 300) return; // klik penutup geseran, bukan ketukan
    moving = moving === x.uid ? null : x.uid; render();
  });
  b.className = "grip";
  b.title = "Geser untuk memindahkan, atau ketuk untuk tombol naik dan turun";
  b.setAttribute("aria-expanded", moving === x.uid);
  b.onpointerdown = (e) => grab(e, li);
  // Tanpa ini browser bisa menyeleksi teks, lalu menganggap geseran berikutnya sebagai "seret teks" dan membatalkannya.
  b.onmousedown = (e) => { e.preventDefault(); getSelection()?.removeAllRanges(); b.focus({ preventScroll: true }); };
  b.ondragstart = (e) => e.preventDefault();
  b.onkeydown = (e) => { const dir = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (dir) { e.preventDefault(); nudge(x.uid, dir); } };
  return b;
}

let queueKey = "", shownSong = null;
function render() {
  const c = current(), on = S.playing || S.frozen;
  $("title").textContent = c ? c.title : "";
  $("by").textContent = c ? [c.channel, SOURCE_NAMES[sourceOf(c.videoId)], `ditambahkan ${c.by}`].filter(Boolean).join(", ") : "";
  document.title = c && S.playing ? `${c.title} | Putar Bareng` : "Putar Bareng";
  const away = host.win !== window && hasPlayer();
  $("blank").hidden = !!c && !away;
  $("blank").textContent = c ? "Tampil di jendela kecil" : "Belum ada lagu";
  $("playIcon").setAttribute("d", on ? PAUSE : PLAY);
  $("play").setAttribute("aria-label", on ? "Jeda" : "Putar");
  for (const b of ["play", "next", "prev", "seek"]) $(b).disabled = !S.queue.length;
  $("repeat").setAttribute("aria-pressed", S.repeat);
  if ($("shuffle").getAttribute("aria-pressed") !== String(S.shuffle)) { $("shuffle").setAttribute("aria-pressed", S.shuffle); shownSong = null; }
  $("roomTitle").textContent = S.name; $("listed").checked = S.listed;
  if (Date.now() - volTouched > 1500) $("volume").value = S.volume;

  const names = lastPeople.filter((p) => p.out && p.pid !== S.me).map((p) => p.name);
  const others = names.length > 2 ? `${names.length} perangkat lain` : names.join(" dan ");
  $("where").textContent = loud() ? (others ? `Musik terdengar di perangkat ini dan ${others}.` : "Musik terdengar di perangkat ini.") + (/^[\d.]+$/.test(location.hostname) ? ` YouTube menolak sebagian lagu di alamat ini. Kalau ini komputer yang menjalankan aplikasinya, pakai http://localhost:${location.port}.` : "") : S.online ? `Musik terdengar di perangkat ${others || S.mainName}. Kamu jadi remote.` : "Belum ada perangkat yang membunyikan musik.";
  $("take").hidden = S.online; renderDevices(); $("release").hidden = !loud();
  renderKaraoke();
  $("trim").hidden = S.isMain || !S.sounds;
  $("trimNow").textContent = trim ? `${trim > 0 ? "maju" : "mundur"} ${Math.abs(Math.round(trim * 1000))} milidetik` : "pas";
  $("video").hidden = loud() || !c || sourceOf(c.videoId) !== "yt";
  $("video").textContent = showVideo ? "Matikan video" : "Tampilkan video";
  renderSilent();
  const showCover = !!c && !hasPlayer();
  $("cover").hidden = !showCover;
  if (showCover && $("cover").dataset.v !== c.videoId) { $("cover").dataset.v = c.videoId; $("cover").src = thumb(c, "hqdefault"); }

  if (!S.queue[1] || !S.queue.some((x) => x.uid === moving)) moving = null;
  const key = S.current + "|" + moving + "|" + S.queue.map((x) => x.uid + x.title).join();
  if (key !== queueKey && !drag) {
    queueKey = key;
    // Fokus keyboard tetap di tombol yang sama setelah daftar digambar ulang.
    const was = $("queue").contains(document.activeElement) && document.activeElement, wasUid = was && was.closest("li").dataset.uid, wasClass = was && was.className;
    const top = $("queue").scrollTop;
    $("queue").replaceChildren(...S.queue.map((x, i) => {
      const now = x.uid === S.current;
      const li = el("li", { className: now ? "song now" : "song" },
        el("button", { type: "button", className: "pick", title: "Putar lagu ini", onclick: () => send({ t: "jump", uid: x.uid }) },
          el("img", { src: thumb(x), alt: "", loading: "lazy" }), el("span", {}, el("b", { textContent: x.title }), el("small", { textContent: [x.channel, x.by].filter(Boolean).join(", dari ") }))));
      li.dataset.uid = x.uid;
      if (S.queue.length > 1) li.prepend(grip(x, li));
      if (now) li.setAttribute("aria-current", "true");
      if (moving === x.uid) {
        const up = iconBtn(UP, `Naikkan: ${x.title}`, () => nudge(x.uid, -1)), down = iconBtn(DOWN, `Turunkan: ${x.title}`, () => nudge(x.uid, 1));
        up.className += " up"; down.className += " down";
        up.disabled = !i; down.disabled = i === S.queue.length - 1;
        li.append(up, down);
        return li;
      }
      if (!now) li.append(iconBtn(NEXT, `Putar berikutnya: ${x.title}`, () => send({ t: "soon", uid: x.uid })));
      li.append(iconBtn(BIN, `Hapus: ${x.title}`, () => send({ t: "remove", uid: x.uid })));
      return li;
    }));
    $("queue").scrollTop = top;
    if (shownSong !== S.current) { // lagu berganti: pastikan terlihat di daftar
      shownSong = S.current;
      const li = $("queue").querySelector(".now");
      if (li) {
        const a = li.getBoundingClientRect(), q = $("queue").getBoundingClientRect();
        if (a.top < q.top || a.bottom > q.bottom) $("queue").scrollTop += a.top - q.top;
      }
    }
    if (was) {
      const li = [...$("queue").children].find((n) => n.dataset.uid === wasUid);
      const again = li && [...li.querySelectorAll("button")].find((b) => b.className === wasClass && !b.disabled);
      (again || li?.querySelector(".grip"))?.focus({ preventScroll: !nudged }); // hanya mengikuti lagu yang baru dipindah dengan tombol
    }
    $("empty").hidden = S.queue.length > 0;
    $("count").textContent = S.queue.length ? `${S.queue.length} lagu` : "";
  }
  tick();
}
function tick() {
  if (!S) return;
  $("dur").textContent = mmss(S.dur);
  $("seek").max = Math.max(1, Math.floor(S.dur));
  if (!seeking) { $("now").textContent = mmss(position()); $("seek").value = position(); }
}
setInterval(tick, 500);

// ---------- pemutar ----------
// Perangkat utama membunyikan musik. Layar lain memutar video yang sama tanpa suara dan mengikuti posisinya.
/** Pindahkan pemutar ke jendela lain, atau kembali ke halaman bila tanpa argumen. */
function moveVideo(win, box) {
  if (!win && host.win === window) return;
  stopPlayer();
  host = win ? { win, box } : { win: window, box: $("screen") };
  if (S) { render(); drive(); }
}
async function drive() {
  const c = current();
  if (!hasPlayer()) return stopPlayer();
  const main = S.isMain, out = loud(), src = sourceOf(c.videoId), want = src + out;
  if (out) keepAwake();
  if (player && kind !== want) stopPlayer();
  if (!player) {
    const h = host;
    try { await loadSource(src, h.win); } catch {
      if (out) hint(`${SOURCE_NAMES[src]} belum bisa dimuat. Mencoba lagi. Kalau terus begini, periksa internet.`);
      else { failed = S.playId; render(); }
      return;
    }
    const now = current();
    if (player || h !== host || !hasPlayer() || loud() !== out || sourceOf(now.videoId) !== src) return;
    kind = want;
    tempo = 1; opened = false; bornAt = Date.now(); fixAt = 0;
    slot = h.win.document.createElement("div");
    slot.className = "slot";
    const inner = slot.appendChild(h.win.document.createElement("div"));
    h.box.prepend(slot);
    const p = player = createPlayer(src, h.win, inner, now, main, out, {
      onReady: () => { if (p === player) { ready = true; apply(); } },
      onStateChange: (e) => { if (p === player && S?.isMain) onStateChange(e); },
      onError: (e) => { if (p === player) onError(e); },
    });
    return;
  }
  apply();
}
function apply() {
  const c = current();
  if (!ready || !hasPlayer() || kind !== sourceOf(c.videoId) + loud()) return;
  if (!loud()) player.mute();
  else {
    // YouTube mengingat status bisu dan volume dari pemutar sebelumnya di browser ini, misalnya
    // saat layar ini masih jadi remote. Pemutar baru di perangkat utama harus selalu bersuara.
    if (S.isMain && tempo !== 1) player.setPlaybackRate(tempo = 1);
    if (!opened) { opened = true; player.unMute(); }
    if (loadedPlay !== S.playId || player.getVolume() !== S.volume) player.setVolume(S.volume);
  }
  if (loadedPlay !== S.playId) {
    loadedPlay = S.playId; seenCue = S.cue;
    const arg = { videoId: playId(c), startSeconds: target() + (S.isMain ? 0 : lead), song: c, karaoke: S.karaoke };
    if (S.playing) player.loadVideoById(arg); else player.cueVideoById(arg);
  } else if (seenCue !== S.cue) {
    seenCue = S.cue;
    sought = Date.now();
    player.seekTo(target() + (S.isMain ? 0 : lead), true);
  }
  const st = player.getPlayerState();
  if (S.playing && st !== 1 && st !== 3) player.playVideo();
  if (!S.playing && (st === 1 || st === 3)) { quiet = Date.now(); player.pauseVideo(); }
  if (!S.playing) hint("");
}
let quiet = 0;
/** Posisi yang seharusnya terdengar di layar ini. `trim` menutup jeda speaker, misalnya Bluetooth. */
let trim = Math.max(-1, Math.min(1, +store.get("pb-trim") || 0));
const target = () => Math.max(0, position() + (S.isMain || !S.sounds ? 0 : trim));
function onStateChange(e) {
  if (!S?.isMain || loadedPlay !== S.playId) return;
  if (e.data === 1) {
    hint("");
    if (!S.playing) { if (Date.now() - quiet < 1500) player.pauseVideo(); else send({ t: "play" }); }
    report(true);
  }
  // Dijeda langsung dari video di perangkat utama: beri tahu semua remote.
  if (e.data === 2 && S.playing) {
    const id = S.playId, cue = S.cue;
    setTimeout(() => { if (S.playing && S.playId === id && S.cue === cue && player?.getPlayerState?.() === 2) send({ t: "pause", away: document.hidden && matchMedia("(pointer:coarse)").matches }); }, 700);
  }
  if (e.data === 0) send({ t: "ended", playId: S.playId });
}
function onError(e) {
  if (!S.isMain) { failed = S.playId; stopPlayer(); render(); lyrics.update(); return; }
  if ([2, 5, 100, 101, 150].includes(e.data)) send({ t: "broken", playId: S.playId });
  else hint(`YouTube menolak memutar video ini (kode ${e.data}).`);
}
function report(force) {
  if (!ready || !S?.isMain || loadedPlay !== S.playId || seenCue !== S.cue || player.getPlayerState() !== 1) return;
  const pos = player.getCurrentTime(), dur = player.getDuration();
  const d = player.getVideoData?.(), c = current();
  if (c?.title === "Video YouTube" && d?.title && d.video_id === c.videoId) send({ t: "meta", playId: S.playId, title: d.title, channel: d.author });
  // Bila beberapa perangkat bersuara bersamaan, patokannya harus lebih teliti.
  const slack = lastPeople.filter((p) => p.out).length > 1 ? 0.08 : 0.6;
  if (Math.abs(pos - position()) > slack || (dur > 0 && Math.abs(dur - S.dur) > 1)) send({ t: "at", playId: S.playId, cue: S.cue, pos, dur, c: Date.now() + offset });
}
setInterval(report, 2000);

// ---------- penjaga suara ----------
// Perangkat utama memeriksa apakah musiknya benar-benar berbunyi. Bila tidak, ia mencoba lagi sendiri,
// lalu memberi tahu semua orang, yang bisa menekan "Nyalakan suara" dari layar mana pun.
let opened = false, bornAt = 0, stuckAt = 0, stuckFor = null, mutedAt = 0, retried = 0, fixAt = 0, remade = null;
let hush = ""; // keadaan suara di perangkat tambahan, hanya ditampilkan di layarnya sendiri
function guard() {
  if (S && !S.isMain && (!S.sounds || !S.playing) && hush) { hush = ""; renderSilent(); }
  if (!S || !loud() || failed === S.playId || !S.playing || !current()) { stuckAt = mutedAt = 0; return; }
  const now = Date.now(), st = ready ? player.getPlayerState() : null;
  const song = S.playId + "/" + S.cue;
  if (st === 1 || stuckFor !== song) { stuckAt = 0; stuckFor = song; retried = 0; }
  if (st !== 1) {
    stuckAt ||= now;
    const t = now - stuckAt;
    if (!player && t > 3000) drive();
    // Pemutar yang tidak pernah siap, atau tetap diam setelah tombol ditekan, dibuat ulang.
    else if ((player && !ready && now - bornAt > 15000) || (fixAt && now - fixAt > 2500)) { fixAt = 0; stopPlayer(); drive(); }
    // Sesekali pemutar YouTube siap tetapi tidak pernah mulai. Buat ulang sekali untuk tiap lagu.
    else if (ready && st !== 3 && t > 8500 && !document.hidden && remade !== song) { remade = song; stopPlayer(); drive(); }
    else if (ready && st !== 3 && t > 2000 * (retried + 1) && retried < 3) { retried++; player.playVideo(); }
  } else fixAt = 0;
  mutedAt = st === 1 && player.isMuted() ? mutedAt || now : 0;
  const why = mutedAt && now - mutedAt > 1500 ? "muted" : stuckAt && document.hidden && now - stuckAt > 2500 ? "hidden" : stuckAt && now - stuckAt > 5000 ? "stuck" : "";
  if (!S.isMain) { if (why !== hush) { hush = why; renderSilent(); } return; }
  if (why !== S.silent) send({ t: "silent", why, playId: S.playId });
}
setInterval(guard, 1000);
function soundOn() {
  if (!S) return;
  if (!loud()) return send({ t: "sound" });
  if (!S.isMain && !hush) send({ t: "sound" });
  if (!ready) return drive();
  opened = true;
  player.unMute(); player.setVolume(S.volume);
  if (S.playing && player.getPlayerState() !== 1) { fixAt = Date.now(); player.playVideo(); }
}
function renderKaraoke() {
  const c = current(), src = c && sourceOf(c.videoId);
  $("karaoke").setAttribute("aria-pressed", S.karaoke);
  const text = !S.karaoke || !c ? "" : src === "au" ? "Suara penyanyi diredam. Hasilnya tergantung rekamannya."
    : src === "sc" ? "Suara penyanyi di SoundCloud tidak bisa diredam, jadi lagunya diputar biasa."
    : c.kv ? `Versi karaoke: ${c.kt}` : c.ks === "self" ? "Lagu ini sudah versi karaoke."
    : c.ks === "nokey" ? "Versi karaoke dicari di YouTube, dan pencariannya belum diaktifkan di situs ini."
    : c.ks === "error" ? "Pencarian versi karaoke gagal, mungkin karena jatah hari ini habis. Lagu asli yang diputar."
    : c.ks ? "Versi karaoke lagu ini tidak ditemukan. Lagu asli yang diputar." : "Mencari versi karaoke…";
  if ($("karText").textContent !== text) $("karText").textContent = text;
  $("karBar").hidden = !text;
  $("version").hidden = !(S.karaoke && c?.kv && c.kn > 1);
}
function renderSilent() {
  const mine = S.isMain || !!hush, why = hush || S.silent, broken = !S.isMain && S.sounds && failed === S.playId;
  const at = mine ? "di perangkat ini" : `di perangkat ${S.mainName}`;
  const text = !current() ? "" : S.frozen ? `Perangkat ${S.mainName} terputus, jadi musik berhenti. Musik lanjut begitu ia kembali, atau pilih perangkat lain.`
    : !S.playing ? "" : broken ? "Lagu ini tidak bisa diputar di perangkat ini." : why === "muted" ? `Suara ${at} dibisukan.`
    : why === "hidden" ? `Lagu belum mulai karena halaman ini ${at} sedang tertutup atau di belakang. Buka tab Putar Bareng di sana.`
    : why === "stuck" ? `Lagu belum berbunyi ${at}. Browser mungkin menahan suaranya, atau internetnya lambat.` + (mine ? " Kalau tombol ini tidak membantu, ketuk videonya." : "")
    : S.volume === 0 ? "Volume sedang 0, jadi musik tidak terdengar." : "";
  if ($("silentText").textContent !== text) $("silentText").textContent = text;
  $("silent").hidden = !text;
  $("sound").hidden = S.frozen || broken || !why || why === "hidden";
}
/** Jaga video di layar lain tetap seiring dengan perangkat utama. */
function follow() {
  if (!ready || !S || S.isMain || !player || loadedPlay !== S.playId || (document.hidden && !S.sounds)) return;
  if (!S.sounds && !player.isMuted()) player.mute();
  const st = player.getPlayerState();
  if (!S.playing) { if (st === 1) player.pauseVideo(); return; }
  if (st === 2 || st === 5) return player.playVideo();
  if (st !== 1) return;
  const late = target() - player.getCurrentTime(), since = Date.now() - sought, far = S.sounds ? 0.35 : 0.7;
  if (S.sounds) {
    // Selisih kecil dikejar dengan tempo yang sedikit berubah, supaya suaranya tidak terputus.
    const rate = Math.abs(late) < 0.05 || Math.abs(late) >= far ? 1 : 1 + Math.sign(late) * (Math.abs(late) < 0.15 ? 0.05 : 0.1);
    if (rate !== tempo) player.setPlaybackRate(tempo = rate);
  }
  if (Math.abs(late) < far || since < 4000) return;
  // Setelah lompat, video butuh waktu memuat. Selisih yang tersisa dipakai untuk lompatan berikutnya.
  if (since < 12000 && Math.abs(late) < 4) lead = Math.max(0, Math.min(3, lead + late));
  sought = Date.now();
  player.seekTo(target() + lead, true);
}
let tempo = 1;
setInterval(follow, 500);
function stopPlayer() {
  if (player) {
    try { player.destroy(); } catch {} // jendelanya mungkin sudah ditutup
    slot?.remove();
    player = slot = null; ready = false; loadedPlay = null;
  }
  hint("");
  wake?.release?.(); wake = null;
}
function hint(text) { $("hint").textContent = text; $("hint").hidden = !text; }
async function keepAwake() {
  if (wake || !navigator.wakeLock || document.hidden) return;
  wake = {};
  try { wake = await navigator.wakeLock.request("screen"); wake.onrelease = () => { wake = null; }; } catch { wake = null; }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && S && loud()) { keepAwake(); if (S.playing && ready && player.getPlayerState() !== 1) player.playVideo(); guard(); } });

// Di perangkat utama posisi dibaca langsung dari pemutar supaya lirik tepat.
const exact = () => (S?.isMain && ready && loadedPlay === S.playId && seenCue === S.cue && player.getPlayerState() === 1 ? player.getCurrentTime() : position());
const lyrics = initLyrics({ $, el, store, send, toast, mmss, current, state: () => S, position: exact, moveVideo, hasPlayer, toggle: () => $("play").click() });

const mic = initMic({ $, el, store, send, state: () => S, people: () => lastPeople });

// ---------- tombol ----------
$("play").onclick = () => send({ t: S.playing || S.frozen ? "pause" : "play" });
$("next").onclick = () => send({ t: "next" });
$("prev").onclick = () => send({ t: "prev" });
$("shuffle").onclick = () => send({ t: "shuffle", on: !S.shuffle });
$("listed").onchange = () => send({ t: "listed", on: $("listed").checked });
$("repeat").onclick = () => send({ t: "repeat", on: !S.repeat });
$("sound").onclick = soundOn;
$("take").onclick = () => send({ t: "use", pid: S.me });
$("pick").onclick = () => showDevices($("devices").hidden);
$("devices").onkeydown = (e) => { if (e.key === "Escape") showDevices(false); };
$("karaoke").onclick = () => send({ t: "karaoke", on: !S.karaoke });
$("version").onclick = () => send({ t: "version" });
const shift = (by) => { trim = Math.round(Math.max(-1, Math.min(1, trim + by)) * 20) / 20; store.set("pb-trim", trim); render(); follow(); };
$("sooner").onclick = () => shift(0.05);
$("delay").onclick = () => shift(-0.05);
$("release").onclick = () => send({ t: "release" });
$("video").onclick = () => { showVideo = !showVideo; failed = null; store.set("pb-video", showVideo ? "on" : "off"); render(); drive(); lyrics.update(); };
$("seek").oninput = () => { seeking = true; $("now").textContent = mmss($("seek").value); };
$("seek").onchange = () => { seeking = false; send({ t: "seek", pos: +$("seek").value }); };
let volTimer;
$("volume").oninput = () => { volTouched = Date.now(); clearTimeout(volTimer); volTimer = setTimeout(() => send({ t: "volume", v: +$("volume").value }), 150); };

$("share").onclick = async () => {
  const url = `${publicUrl}/r/${room}`;
  if (navigator.share && matchMedia("(pointer:coarse)").matches) { try { return await navigator.share({ title: "Putar Bareng", text: "Yuk isi antrean musiknya:", url }); } catch (e) { if (e.name === "AbortError") return; } }
  try { await navigator.clipboard.writeText(url); toast("Link sudah disalin. Kirim ke teman-temanmu."); } catch { toast(url); }
};

let searches = 0;
const isLink = (t) => /^(https?:\/\/)?([\w-]+\.)*(youtube\.com|youtu\.be|youtube-nocookie\.com|soundcloud\.com|audius\.co|spotify\.com|spotify\.link)\//i.test(t) || /^https?:\/\//i.test(t);
function add(link) { $("addBtn").disabled = true; $("addMsg").textContent = ""; send({ t: "add", link }); setTimeout(() => { $("addBtn").disabled = false; }, 8000); }
// Bila pencarian YouTube di sini tidak bisa dipakai, link ini membuka hasil untuk judul yang sama di YouTube.
const ytLink = () => { const q = $("q").value.trim(); $("ytlink").href = "https://www.youtube.com" + (q && !isLink(q) ? "/results?search_query=" + encodeURIComponent(q) : ""); };
$("src").onchange = () => { const q = $("q").value.trim(); if (q && !isLink(q)) $("addForm").requestSubmit(); };
$("q").oninput = () => { ytLink(); $("addBtn").textContent = isLink($("q").value.trim()) ? "Tambah" : "Cari"; };
$("addForm").onsubmit = async (e) => {
  e.preventDefault();
  const q = $("q").value.trim();
  if (!q) return;
  if (isLink(q)) return add(q);
  const src = $("src").value, nth = ++searches;
  $("addBtn").disabled = true; $("addMsg").textContent = "Mencari…"; $("results").hidden = true; ytLink();
  try {
    const d = await (await fetch(`/api/search?src=${src}&q=` + encodeURIComponent(q))).json();
    if (nth !== searches) return; // sudah ada pencarian yang lebih baru
    if (d.error) throw new Error(d.error);
    $("addMsg").textContent = d.items.length ? "" : "Tidak ada hasil. Coba kata lain.";
    $("results").replaceChildren(el("p", { className: "small", textContent: `Hasil dari ${SOURCE_NAMES[src]}` }), ...d.items.map((x) => {
      const go = (ev) => { add(sourceOf(x.videoId) === "yt" ? "https://youtu.be/" + x.videoId : x.videoId); ev.currentTarget.closest(".song").remove(); };
      return el("div", { className: "song" }, el("button", { type: "button", className: "pick", title: "Tambah ke antrean", onclick: go },
        el("img", { src: thumb(x), alt: "", loading: "lazy" }), el("span", {}, el("b", { textContent: x.title }), el("small", { textContent: x.channel }))), iconBtn(PLUS, `Tambah: ${x.title}`, go));
    }), el("button", { type: "button", textContent: "Tutup hasil", onclick: () => { $("results").hidden = true; } }));
    $("results").hidden = !d.items.length;
  } catch (err) {
    if (nth !== searches) return;
    $("addMsg").textContent = /fetch|json|network/i.test(err.message) ? "Pencarian gagal. Periksa internet, lalu coba lagi." : err.message;
    if (src === "yt") $("ytlink").hidden = false;
  }
  $("addBtn").disabled = false;
};

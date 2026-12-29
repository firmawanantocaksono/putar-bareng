// Panel lirik, terjemahan, dan jendela picture in picture (isinya lirik atau video).
const LANGS = { id: "Indonesia", en: "Inggris", ms: "Melayu", jv: "Jawa", su: "Sunda", ja: "Jepang", ko: "Korea", zh: "Mandarin", ar: "Arab", hi: "Hindi", es: "Spanyol", fr: "Prancis", de: "Jerman", pt: "Portugis", th: "Thai", vi: "Vietnam" };

export function initLyrics({ $, el, store, send, toast, mmss, current, state, position, moveVideo, hasPlayer, toggle }) {
  let video = null, asked = null, data = null, tr = null, lang = store.get("pb-lang") || "", at = -1;
  const views = new Set();

  // ---------- satu tampilan lirik (dipakai di halaman dan di jendela PiP) ----------
  function makeView(box) {
    const v = { box, held: 0, rows: [] };
    for (const ev of ["wheel", "touchmove", "pointerdown"]) box.addEventListener(ev, () => { v.held = Date.now(); }, { passive: true });
    views.add(v);
    return v;
  }
  function paint(v) {
    const doc = v.box.ownerDocument;
    v.box.classList.toggle("plain", !data?.synced);
    v.rows = (data?.lines || []).map((l, i) => {
      const n = doc.createElement(data.synced ? "button" : "div");
      n.className = "ln";
      n.append(l.x || (data.synced ? "♪" : "\u00a0"));
      if (tr?.[i]) { const t = doc.createElement("i"); t.textContent = tr[i]; n.append(t); }
      if (data.synced) { n.type = "button"; n.title = "Lompat ke bagian ini"; n.onclick = () => { v.held = 0; send({ t: "seek", pos: Math.max(0, l.t + data.offset) }); }; }
      return n;
    });
    v.box.replaceChildren(...v.rows);
    v.box.scrollTop = 0;
    mark(v, "instant");
  }
  function mark(v, behavior = "smooth") {
    v.rows.forEach((n, i) => { n.classList.toggle("on", !!data?.synced && i === at); });
    const n = v.rows[at];
    if (!n || !data?.synced || Date.now() - v.held < 4000) return;
    v.box.scrollTo({ top: n.offsetTop - v.box.offsetTop - v.box.clientHeight / 2 + n.offsetHeight / 2, behavior });
  }
  makeView($("lines"));
  const paintAll = () => { at = find(); views.forEach(paint); draw(); };
  function find() {
    if (!data?.synced || !state()) return -1;
    const p = position() + 0.15 - data.offset;
    let i = -1;
    while (i + 1 < data.lines.length && data.lines[i + 1].t <= p) i++;
    return i;
  }

  // ---------- data ----------
  function message(text) { $("lyMsg").textContent = text; }
  function update() {
    const c = current();
    if ((c?.videoId || null) !== video) {
      video = c?.videoId || null; asked = data = tr = null; at = -1;
      $("lyResults").replaceChildren(); $("lyq").value = c ? c.title.slice(0, 120) : "";
      message(c ? "Lirik muncul setelah lagunya mulai diputar." : "Lirik muncul di sini saat ada lagu.");
      paintAll();
    }
    // Durasi dipakai untuk memilih versi lirik yang tepat, jadi tunggu sampai diketahui.
    if (c && !asked && state().dur > 0) { asked = video; message("Mencari lirik…"); send({ t: "lyrics", v: video }); }
    if (win && mode === "video" && (shown === "video") !== hasPlayer()) fill("video");
    if (win) win.document.getElementById("pm").hidden = !hasPlayer();
    if (win) { win.document.getElementById("pp").textContent = state().playing || state().frozen ? "Jeda" : "Putar"; }
    draw();
  }
  function translate() {
    tr = null;
    if (lang && data?.lines?.length) { message("Menerjemahkan…"); send({ t: "translate", v: video, lang }); }
    else if (data?.lines?.length) message(data.synced ? "" : "Lirik ini tidak punya penanda waktu, jadi tidak berjalan otomatis.");
    paintAll();
  }
  function receive(m) {
    if (m.t === "lyricsFound") {
      $("lyResults").replaceChildren(...(m.items.length ? m.items.map((x) => el("button", { type: "button", onclick: () => { send({ t: "lyricsPick", v: video, id: x.id }); $("lyResults").replaceChildren(); } },
        `${x.name}, ${x.artist} (${mmss(x.duration)}${x.synced ? "" : ", tanpa penanda waktu"})`)) : ["Tidak ada hasil. Coba kata lain."]));
      return;
    }
    if (m.t === "lyricsError") {
      if (m.for === "lyricsSearch") return $("lyResults").replaceChildren(m.text);
      if (m.v === video) message(m.text);
      return;
    }
    if (!m.v || m.v !== video) return;
    if (m.t === "lyrics") {
      data = m.data.none ? null : m.data; tr = null;
      if (!data) { message("Lirik belum ditemukan. Coba cari sendiri di bawah."); return paintAll(); }
      if (data.instrumental) { message("Lagu ini instrumental."); return paintAll(); }
      offset(); translate();
    }
    if (m.t === "lyricsOffset" && data) { data.offset = m.offset; offset(); }
    if (m.t === "translation" && data && m.id === data.id && m.lang === lang) {
      tr = m.lines;
      message(tr.some(Boolean) ? (data.synced ? "" : "Lirik ini tidak punya penanda waktu, jadi tidak berjalan otomatis.") : "Liriknya sudah dalam bahasa itu.");
      paintAll();
    }
  }
  function offset() { const o = data?.offset || 0; $("offset").textContent = `${o > 0 ? "+" : ""}${String(o).replace(".", ",")} dtk`; }
  const shift = (d) => { if (data?.synced) { data.offset = Math.round((data.offset + d) * 10) / 10; offset(); send({ t: "lyricsOffset", v: video, offset: data.offset }); } };
  $("earlier").onclick = () => shift(-0.5);
  $("later").onclick = () => shift(0.5);
  $("lyForm").onsubmit = (e) => { e.preventDefault(); const q = $("lyq").value.trim(); if (q && video) { $("lyResults").replaceChildren("Mencari…"); send({ t: "lyricsSearch", q }); } };
  for (const [k, v] of Object.entries(LANGS)) $("lang").append(el("option", { value: k, textContent: `Terjemahan ${v}` }));
  $("lang").value = lang in LANGS ? lang : (lang = "");
  $("lang").onchange = () => { lang = $("lang").value; store.set("pb-lang", lang); translate(); };

  function tick() { const i = find(); if (i !== at) { at = i; views.forEach((v) => mark(v)); } if (win) win.document.getElementById("pt").textContent = (shown === "video" && $("hint").textContent) || current()?.title || "Belum ada lagu"; draw(); }
  setInterval(tick, 250);
  let worker = null;
  const fast = (on) => { if (on && !worker) { worker = new Worker("/tick.js"); worker.onmessage = tick; } if (!on) { worker?.terminate(); worker = null; } };

  // ---------- picture in picture ----------
  let win = null, area = null, shown = "", mode = store.get("pb-pip") === "video" ? "video" : "lyrics", video2 = null, ctx = null;
  const docPip = window.documentPictureInPicture;
  function note(text) { $("pipNote").textContent = text; $("pipNote").hidden = !text; }
  /** Isi jendela kecil dengan lirik atau video; bisa diganti saat jendelanya terbuka. */
  function fill(want) {
    if (want === "video" && !hasPlayer()) want = "lyrics"; // lagu ini tidak punya video, atau videonya dimatikan
    if (want === shown) return;
    const d = win.document;
    views.forEach((v) => { if (v.box !== $("lines")) views.delete(v); });
    if (shown === "video") moveVideo();
    shown = want;
    if (want === "video") {
      const f = Object.assign(d.createElement("iframe"), { src: location.origin + "/mini", allow: "autoplay; encrypted-media; picture-in-picture", title: "Video YouTube" });
      f.onload = () => { if (win && shown === "video" && f.isConnected) moveVideo(f.contentWindow, f.contentDocument.body); };
      area.replaceChildren(f);
    } else {
      const box = Object.assign(d.createElement("div"), { className: "lines" });
      area.replaceChildren(box);
      paint(makeView(box));
    }
    d.getElementById("pm").textContent = want === "video" ? "Lihat lirik" : "Lihat video";
    d.getElementById("pm").hidden = !hasPlayer();
  }
  function choose(want) { mode = want; store.set("pb-pip", mode); $("pipMode").value = mode; note(""); if (win) fill(mode); }
  async function openWindow() {
    win = await docPip.requestWindow(mode === "video" ? { width: 480, height: 380 } : { width: 380, height: 420 });
    const d = win.document;
    // Aturan gaya disalin langsung supaya jendela kecil tidak perlu mengunduh berkas lagi.
    const css = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules].map((r) => r.cssText); } catch { return []; } }).join("\n");
    d.head.append(Object.assign(d.createElement("style"), { textContent: css }));
    d.title = "Putar Bareng";
    d.body.className = "pip";
    const title = Object.assign(d.createElement("b"), { id: "pt" }), bar = Object.assign(d.createElement("div"), { className: "buttons bar" });
    const btn = (text, fn, id = "") => Object.assign(d.createElement("button"), { textContent: text, onclick: fn, id });
    bar.append(btn("Sebelumnya", () => send({ t: "prev" })), btn("Putar", toggle, "pp"), btn("Berikutnya", () => send({ t: "next" })), btn("", () => choose(shown === "video" ? "lyrics" : "video"), "pm"));
    area = Object.assign(d.createElement("div"), { className: "area" });
    d.body.append(title, area, bar);
    shown = "";
    fill(mode); update(); tick(); fast(true); label();
    win.addEventListener("resize", () => views.forEach((v) => mark(v, "instant")));
    win.addEventListener("pagehide", () => {
      const was = shown;
      win = null; shown = "";
      views.forEach((v) => { if (v.box !== $("lines")) views.delete(v); });
      if (was === "video") moveVideo();
      fast(false); label();
    });
  }

  // Cadangan untuk browser tanpa jendela PiP dan untuk alamat http: lirik digambar ke video.
  const canVideo = !docPip && document.pictureInPictureEnabled && !!HTMLCanvasElement.prototype.captureStream;
  function prepareVideo() {
    const c = el("canvas", { width: 960, height: 540 });
    ctx = c.getContext("2d");
    video2 = $("pipVideo");
    draw(true);
    video2.srcObject = c.captureStream(10);
    video2.play().catch(() => {});
    video2.addEventListener("enterpictureinpicture", () => { fast(true); label(); });
    video2.addEventListener("leavepictureinpicture", () => { fast(false); label(); });
    video2.addEventListener("pause", () => { if (document.pictureInPictureElement) video2.play().catch(() => {}); });
  }
  function wrap(text, width, max) {
    const out = []; let row = "";
    for (const w of text.split(" ")) { const t = row ? row + " " + w : w; if (row && ctx.measureText(t).width > width) { out.push(row); row = w; } else row = t; }
    if (row) out.push(row);
    if (out.length > max) { out.length = max; out[max - 1] += "…"; }
    return out;
  }
  function draw(force) {
    if (!ctx || !(force || document.pictureInPictureElement)) return;
    const c = current();
    ctx.fillStyle = "#22101b"; ctx.fillRect(0, 0, 960, 540);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const text = (s, y, size, color, weight, max) => { ctx.font = `${weight} ${size}px Onest, system-ui, sans-serif`; ctx.fillStyle = color; const rows = wrap(s, 880, max); rows.forEach((r, i) => ctx.fillText(r, 480, y + i * size * 1.2, 900)); return y + rows.length * size * 1.2; };
    text(c?.title || "Putar Bareng", 45, 30, "#d3aeb0", 500, 1);
    if (data?.synced) {
      const l = data.lines[at];
      let y = text(l ? l.x || "♪" : "♪", 160, 58, "#fff1ea", 800, 3);
      if (tr?.[at]) y = text(tr[at], y + 14, 40, "#ffc3ae", 500, 2);
      const next = data.lines[at + 1]?.x;
      if (next && y < 440) text(next, 495, 30, "#d3aeb0", 500, 1);
    } else text($("lyMsg").textContent || "Lirik ini tidak punya penanda waktu.", 220, 36, "#d3aeb0", 500, 4);
  }

  function label() { $("pip").textContent = win || document.pictureInPictureElement ? "Tutup jendela" : "Picture in picture"; }
  if (canVideo) document.addEventListener("click", prepareVideo, { once: true });
  $("pipMode").value = mode;
  $("pipMode").onchange = () => choose($("pipMode").value);
  $("pip").onclick = async () => {
    note("");
    try {
      if (win) return win.close();
      if (document.pictureInPictureElement) return await document.exitPictureInPicture();
      if (docPip) return await openWindow();
      if (mode === "video") return note(hasPlayer()
        ? `Di alamat atau browser ini, buka videonya dari pemutar YouTube: klik kanan dua kali pada video di atas, lalu pilih "Picture in picture". Tombol ini bisa membukanya langsung di Chrome lewat https${/^[\d.]+$/.test(location.hostname) ? ` atau http://localhost:${location.port} di komputer yang menjalankan aplikasinya` : ""}.`
        : "Lagu ini tidak punya video di layar ini. Pilih jendela lirik.");
      if (canVideo) return await video2.requestPictureInPicture();
      toast("Browser ini belum mendukung picture in picture. Coba Chrome atau Edge di komputer.");
    } catch { toast("Picture in picture tidak bisa dibuka. Coba klik sekali lagi."); }
  };
  return { update, receive };
}

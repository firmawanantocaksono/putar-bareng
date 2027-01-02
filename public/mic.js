// Mikrofon: suara dikirim langsung antarperangkat lewat WebRTC. Server hanya mempertemukan keduanya.
// Daftar tujuan yang benar ada di server (people[].mic.to); halaman ini menyesuaikan sambungannya.
const ICE = { iceServers: [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }] };

export function initMic({ $, el, store, send, state, people }) {
  let noise = false, bus = null, stream = null, meter = null, lock = null, busy = false, volTimer, listKey = "";
  const out = new Map(); // pid tujuan -> { pc, n, tries, state, queue }
  const into = new Map(); // sid pengirim -> { pc, n, pid, gain, audio, queue }
  let ctx = null;
  const mine = () => people().find((p) => p.pid === state()?.me);
  const chosen = () => mine()?.mic?.to || [];

  // ---------- kandidat jaringan, dikirim berkelompok ----------
  function trickle(pc, to, n) {
    let list = [], timer;
    pc.onicecandidate = (e) => {
      if (e.candidate) list.push(e.candidate.toJSON());
      clearTimeout(timer);
      timer = setTimeout(() => { if (list.length) send({ t: "rtc", to: to(), d: { k: "ice", n, list: list.splice(0) } }); }, 60);
    };
  }
  async function addIce(p, list) {
    if (!p.pc.remoteDescription) return p.queue.push(...list);
    for (const c of list) try { await p.pc.addIceCandidate(c); } catch {}
  }

  // ---------- pengirim ----------
  async function connect(pid, tries = 0) {
    const pc = new RTCPeerConnection(ICE), n = Math.random().toString(36).slice(2, 10);
    const p = { pc, n, tries, state: "new", queue: [] };
    out.set(pid, p);
    trickle(pc, () => pid, n);
    pc.onconnectionstatechange = () => {
      if (out.get(pid) !== p) return;
      p.state = pc.connectionState;
      if (p.state === "connected") p.tries = 0;
      if (p.state === "failed" && p.tries < 3) { pc.close(); setTimeout(() => { if (out.get(pid) === p && stream) connect(pid, p.tries + 1); }, 1500); }
      render();
    };
    const sender = pc.addTrack(stream.getAudioTracks()[0], stream);
    try {
      await pc.setLocalDescription(await pc.createOffer());
      const set = sender.getParameters();
      if (set.encodings?.[0]) { Object.assign(set.encodings[0], { maxBitrate: 96000, networkPriority: "high", priority: "high" }); sender.setParameters(set).catch(() => {}); }
      send({ t: "rtc", to: pid, d: { k: "offer", n, sdp: pc.localDescription.sdp } });
    } catch { p.state = "failed"; }
    render();
  }
  function close(pid) { const p = out.get(pid); out.delete(pid); p?.pc.close(); }

  async function start() {
    if (busy || stream) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) return say("Browser hanya mengizinkan mikrofon lewat alamat https. Buka ruang ini lewat alamat https situsnya.");
    busy = true; say("Izinkan mikrofon di browser…"); render();
    try {
      stream = await open();
    } catch (e) {
      busy = false;
      say(e.name === "NotAllowedError" ? "Mikrofon ditolak. Izinkan mikrofon untuk situs ini di pengaturan browser, lalu coba lagi." : e.name === "NotFoundError" ? "Tidak ada mikrofon di perangkat ini." : "Mikrofon tidak bisa dibuka. Mungkin sedang dipakai aplikasi lain.");
      return render();
    }
    busy = false; say("");
    watch();
    awake();
    publish(picks());
    render();
  }
  /** Tanpa noise cancelling, nyanyian terdengar utuh. Sebagian browser (iPhone) hanya punya keduanya sekaligus. */
  const open = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: noise, noiseSuppression: noise, autoGainControl: false, channelCount: 1 } });
  function watch() {
    const t = stream.getAudioTracks()[0], got = t.getSettings?.() || {};
    t.onended = () => { stop(); say("Mikrofon dihentikan oleh perangkat ini."); };
    meter = level(stream);
    if (noise && !got.noiseSuppression && !got.echoCancellation) say("Browser ini tidak menyediakan noise cancelling.");
  }
  /** Noise cancelling hanya bisa diubah dengan membuka mikrofon lagi. Sambungannya tetap. */
  async function reopen() {
    if (!stream || busy) return;
    busy = true; say(""); render();
    for (const t of stream.getTracks()) { t.onended = null; t.stop(); }
    meter?.(); meter = null;
    try { stream = await open(); } catch { busy = false; stop(); return say("Mikrofon tidak bisa dibuka lagi. Coba nyalakan ulang."); }
    busy = false;
    watch();
    for (const p of out.values()) p.pc.getSenders()[0]?.replaceTrack(stream.getAudioTracks()[0]).catch(() => {});
    if (noise !== $("fxNoise").checked) { noise = $("fxNoise").checked; return reopen(); }
    render();
  }
  function stop() {
    if (!stream) return;
    for (const t of stream.getTracks()) { t.onended = null; t.stop(); }
    stream = null; meter?.(); meter = null;
    for (const pid of [...out.keys()]) close(pid);
    lock?.release?.().catch(() => {}); lock = null;
    send({ t: "mic", on: false });
    render();
  }
  /** Pilihan awal: perangkat yang sedang membunyikan musik. */
  let picked = null;
  const picks = () => picked || people().filter((p) => p.out && p.pid !== state().me).map((p) => p.pid);
  const publish = (to) => { picked = to; if (stream) send({ t: "mic", on: true, to, vol: +$("micVol").value, fx: fx() }); else render(); };
  function level(s) {
    const c = new AudioContext(), a = c.createAnalyser(), buf = new Float32Array(a.fftSize = 1024);
    c.createMediaStreamSource(s).connect(a);
    const t = setInterval(() => { a.getFloatTimeDomainData(buf); let m = 0; for (const x of buf) m = Math.max(m, Math.abs(x)); $("micLevel").value = Math.min(1, m * 1.5); }, 100);
    return () => { clearInterval(t); c.close(); $("micLevel").value = 0; };
  }
  async function awake() { try { lock = await navigator.wakeLock?.request("screen"); } catch {} }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && stream) awake(); if (!document.hidden) ctx?.resume().catch(() => {}); });

  // ---------- penerima ----------
  /** Lunakkan puncak suara supaya tidak pecah, tanpa menambah jeda. Masukannya setengah ukuran, jadi rentangnya -2 sampai 2. */
  function softClip(c) {
    const s = c.createWaveShaper();
    s.curve = Float32Array.from({ length: 4097 }, (_, i) => { const x = (i / 2048 - 1) * 2, a = Math.abs(x); return Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); });
    return s;
  }
  const PARTS = ["bass", "treble", "gain", "wait", "again", "wet", "check"];
  function build(p) {
    p.src.disconnect();
    for (const k of PARTS) p[k]?.disconnect();
    const shelf = (type, hz) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; return f; };
    Object.assign(p, { bass: shelf("lowshelf", 220), treble: shelf("highshelf", 3500), wait: ctx.createDelay(1), again: ctx.createGain(), gain: ctx.createGain(), wet: ctx.createGain(), check: ctx.createAnalyser() });
    p.src.connect(p.bass).connect(p.treble).connect(p.gain).connect(bus);
    // Delay hanya menambah gema di belakang; suara aslinya tidak ikut terlambat.
    p.gain.connect(p.wait); p.wait.connect(p.again).connect(p.wait); p.wait.connect(p.wet).connect(bus);
    p.check.fftSize = 32768; p.gain.connect(p.check); p.wait.connect(p.check);
  }
  // Satu nilai rusak (NaN) di filter atau gema akan membisukan mikrofon selamanya, jadi rangkaiannya dibuat ulang.
  const probe = new Float32Array(32768); // sekitar 0,7 detik, lebih panjang dari jarak pemeriksaan
  setInterval(() => {
    let bad = false;
    for (const p of into.values()) if (p.check) { p.check.getFloatTimeDomainData(probe); if (!probe.every(Number.isFinite)) { build(p); bad = true; } }
    if (bad) volumes();
  }, 500);
  async function answer(m) {
    drop(m.sid);
    const pc = new RTCPeerConnection(ICE), p = { pc, n: m.d.n, pid: m.from, queue: [] };
    into.set(m.sid, p);
    trickle(pc, () => m.sid, p.n);
    pc.ontrack = (e) => {
      try { e.receiver.jitterBufferTarget = 0; } catch {}
      if ("playoutDelayHint" in e.receiver) e.receiver.playoutDelayHint = 0;
      const s = e.streams[0] || new MediaStream([e.track]);
      ctx ||= new AudioContext({ latencyHint: "interactive" });
      ctx.resume().catch(() => {});
      // Chrome baru mengalirkan suara WebRTC ke Web Audio bila juga terpasang di elemen audio.
      p.audio = Object.assign(new Audio(), { srcObject: s, muted: true }); p.audio.play().catch(() => {});
      // Satu pelunak untuk semua mikrofon, supaya jumlahnya juga tidak pecah.
      if (!bus) { bus = softClip(ctx); bus.connect(ctx.destination); }
      p.src = ctx.createMediaStreamSource(s);
      build(p);
      volumes();
    };
    pc.onconnectionstatechange = () => { if (["failed", "closed"].includes(pc.connectionState) && into.get(m.sid) === p) drop(m.sid); render(); };
    try {
      await pc.setRemoteDescription({ type: "offer", sdp: m.d.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      send({ t: "rtc", to: m.sid, d: { k: "answer", n: p.n, sdp: pc.localDescription.sdp } });
      addIce(p, p.queue.splice(0));
    } catch { drop(m.sid); }
  }
  function drop(sid) { const p = into.get(sid); into.delete(sid); if (!p) return; p.pc.close(); p.src?.disconnect(); for (const k of PARTS) p[k]?.disconnect(); if (p.audio) p.audio.srcObject = null; if (!into.size && ctx) { ctx.close(); ctx = bus = null; } }
  function volumes() { for (const p of into.values()) {
    const m = people().find((x) => x.pid === p.pid)?.mic;
    if (!p.gain || !m) continue;
    const set = (param, v) => param.setTargetAtTime(v, ctx.currentTime, 0.02), e = m.fx.echo / 100;
    set(p.gain.gain, m.vol / 200); set(p.bass.gain, m.fx.bass); set(p.treble.gain, m.fx.treble);
    set(p.wait.delayTime, m.fx.time / 1000); set(p.wet.gain, e * 0.7); set(p.again.gain, e ? 0.2 + e * 0.35 : 0);
  } }

  // ---------- pesan ----------
  function receive(m) {
    if (m.t !== "rtc") return;
    const d = m.d || {};
    if (d.k === "offer") return answer(m);
    const p = [...out.values(), ...into.values()].find((x) => x.n === d.n);
    if (!p) return;
    if (d.k === "answer") p.pc.setRemoteDescription({ type: "answer", sdp: d.sdp }).then(() => addIce(p, p.queue.splice(0))).catch(() => {});
    if (d.k === "ice" && Array.isArray(d.list)) addIce(p, d.list);
  }
  /** Dipanggil setiap daftar orang berubah. */
  function update() {
    if (!state()) return;
    const here = new Set(people().map((p) => p.pid));
    if (stream) {
      const me = mine();
      if (me && !me.mic) send({ t: "mic", on: true, to: picks(), vol: +$("micVol").value, fx: fx() }); // koneksi ke server sempat putus
      else if (me) {
        picked = me.mic.to;
        for (const pid of out.keys()) if (!me.mic.to.includes(pid) || !here.has(pid)) close(pid);
        for (const pid of me.mic.to) if (here.has(pid) && !out.has(pid)) connect(pid);
      }
    }
    for (const [sid, p] of into) if (!people().find((x) => x.pid === p.pid)?.mic?.to.includes(state().me)) drop(sid);
    volumes(); render();
  }

  // ---------- tampilan ----------
  function say(text) { $("micMsg").textContent = text; }
  const STATUS = { connected: "tersambung", failed: "tidak bisa tersambung, coba pakai Wi-Fi yang sama", disconnected: "terputus, mencoba lagi" };
  function render() {
    const s = state();
    if (!s) return;
    $("mic").setAttribute("aria-pressed", !!stream);
    $("micGo").textContent = stream ? "Matikan mikrofon" : "Nyalakan mikrofon"; $("micGo").disabled = busy;
    $("micLive").hidden = !stream;
    const to = stream ? chosen() : picks(), others = people().filter((p) => p.pid !== s.me);
    const rows = others.map((p) => ({ pid: p.pid, name: p.name, on: to.includes(p.pid), info: [p.device, stream && to.includes(p.pid) && (STATUS[out.get(p.pid)?.state] || "menyambung…")].filter(Boolean).join(", ") }));
    const key = JSON.stringify(rows);
    if (key !== listKey) {
      listKey = key;
      const had = $("micList").contains(document.activeElement) && document.activeElement.dataset.pid;
      $("micList").replaceChildren(...rows.map((r) => {
        const box = el("input", { type: "checkbox", checked: r.on, onchange: () => { const now = new Set(stream ? chosen() : picks()); now[box.checked ? "add" : "delete"](r.pid); publish([...now]); } });
        box.dataset.pid = r.pid;
        return el("li", { className: r.on ? "on" : "" }, el("label", {}, box, el("span", {}, el("b", { textContent: r.name }), el("small", { textContent: r.info }))));
      }));
      if (had) [...$("micList").querySelectorAll("input")].find((b) => b.dataset.pid === had)?.focus();
    }
    $("micNone").hidden = others.length > 0;
    const here = people().filter((p) => p.mic?.to.includes(s.me)), live = people().filter((p) => p.mic && p.pid !== s.me);
    $("micNote").hidden = !live.length;
    $("micNoteText").textContent = live.map((p) => { const t = p.mic.to.map((pid) => (pid === s.me ? "perangkat ini" : people().find((x) => x.pid === pid)?.name)).filter(Boolean); return `Mikrofon ${p.name} ${t.length ? "terdengar di " + t.join(" dan ") : "belum punya tujuan"}.`; }).join(" ");
    $("micOff").hidden = !here.length;
  }
  const show = (on) => { $("micPanel").hidden = !on; $("mic").setAttribute("aria-expanded", on); if (on) { render(); $("micPanel").scrollIntoView({ block: "nearest" }); } };
  $("mic").onclick = () => show($("micPanel").hidden);
  $("micGo").onclick = () => (stream ? stop() : start());
  $("micOff").onclick = () => send({ t: "micOff" });
  // ---------- pengatur suara ----------
  const START = { echo: 0, time: 280, bass: 0, treble: 0 }, id = (k) => $("fx" + k[0].toUpperCase() + k.slice(1));
  const fx = () => Object.fromEntries(Object.keys(START).map((k) => [k, +id(k).value]));
  const tell = () => { clearTimeout(volTimer); volTimer = setTimeout(() => { if (stream) publish(chosen()); }, 150); };
  function labels() {
    const db = (v) => (v > 0 ? "+" : "") + v + " dB";
    $("fxEchoNow").textContent = $("fxEcho").value === "0" ? "mati" : $("fxEcho").value + "%"; $("fxTimeNow").textContent = $("fxTime").value + " ms";
    $("fxBassNow").textContent = db(+$("fxBass").value); $("fxTrebleNow").textContent = db(+$("fxTreble").value);
    $("fxTime").disabled = $("fxEcho").value === "0";
  }
  const keep = () => { labels(); store.set("pb-mic-fx", JSON.stringify({ ...fx(), noise: $("fxNoise").checked })); tell(); };
  const noiseTo = (on) => { $("fxNoise").checked = on; if (!busy && noise !== on) { noise = on; reopen(); } };
  let saved = {}; try { saved = JSON.parse(store.get("pb-mic-fx")) || {}; } catch {}
  for (const k in START) { if (Number.isFinite(saved[k])) id(k).value = saved[k]; id(k).oninput = keep; }
  $("fxNoise").checked = noise = saved.noise === true;
  $("fxNoise").onchange = () => { noiseTo($("fxNoise").checked); keep(); };
  $("fxReset").onclick = () => { for (const k in START) id(k).value = START[k]; noiseTo(false); keep(); };
  labels();
  $("micVol").oninput = tell;
  addEventListener("pagehide", () => { for (const t of stream?.getTracks() || []) t.stop(); });
  return { receive, update };
}

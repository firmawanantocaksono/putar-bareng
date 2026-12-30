import { DurableObject } from "cloudflare:workers";
import { NO_TITLE } from "./youtube.js";
import { resolve } from "./sources.js";
import { LANGS, findLyrics, searchLyrics, getLyrics, translate } from "./lyrics.js";

const MAX_QUEUE = 300;
const MAX_PEOPLE = 100;
const IDLE_DAYS = 30;

const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);
const uid = () => crypto.randomUUID().slice(0, 8);

const ALIVE = 150e3; // tab di belakang mengirim ping paling jarang sekali semenit

/** Urutan acak yang selalu berbeda dari urutan semula. */
export function mix(list) {
  const out = [...list];
  for (let tries = 0; tries < 20; tries++) {
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    if (out.length < 2 || out.some((x, i) => x !== list[i])) break;
  }
  return out;
}

const emptyState = () => ({
  code: "",         // kode ruang di alamatnya
  name: "",         // nama ruang
  listed: true,     // tampil di daftar ruang di halaman depan
  shuffle: false,   // mode acak; setiap lagu menyimpan urutan aslinya di `n`
  queue: [],        // { uid, videoId, title, channel, by }
  current: null,    // uid lagu yang sedang aktif
  playId: 0,        // naik setiap kali sebuah lagu (di)mulai dari awal
  playing: false,
  pos: 0,           // posisi (detik) pada waktu `at`
  at: 0,
  dur: 0,           // durasi lagu, dilaporkan perangkat utama
  cue: 0,           // naik saat perangkat utama harus lompat ke `pos`
  volume: 80,
  repeat: false,
  silent: "",       // laporan perangkat utama: "muted" (dibisukan), "hidden" (tabnya di belakang), atau "stuck" (tidak mau mulai)
  ended: false,     // antrean sudah habis diputar
  frozen: false,    // seharusnya berputar, tetapi perangkat utama sedang tidak terhubung
  main: null,       // id rahasia perangkat utama (sumber suara)
  mainName: "",
});

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.buckets = new WeakMap();
    this.jobs = new Map();      // pekerjaan lirik yang sedang berjalan, supaya tidak dobel
    this.translations = [];     // waktu terjemahan terakhir, untuk membatasi jatah
    ctx.blockConcurrencyWhile(async () => {
      this.s = { ...emptyState(), ...(await ctx.storage.get("state")) };
      // Ruang lama mungkin masih berisi lagu ganda.
      const active = this.s.queue.find((x) => x.uid === this.s.current)?.videoId, seen = new Set();
      this.s.queue = this.s.queue.filter((x) => (x.videoId === active ? x.uid === this.s.current : !seen.has(x.videoId) && seen.add(x.videoId)));
    });
  }

  // ---------- koneksi ----------
  async fetch(req) {
    this.s.code ||= new URL(req.url).pathname.split("/").pop();
    if (this.ctx.getWebSockets().length >= MAX_PEOPLE) return new Response("Ruang penuh", { status: 503 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id: null, name: "", main: false });
    await this.ctx.storage.setAlarm(Date.now() + IDLE_DAYS * 864e5);
    return new Response(null, { status: 101, webSocket: client });
  }

  async alarm() {
    if (this.people().length) return this.ctx.storage.setAlarm(Date.now() + IDLE_DAYS * 864e5);
    await this.ctx.storage.deleteAll();
    this.s = emptyState();
    this.told = undefined;
  }

  async webSocketClose(ws) { await this.left(ws); }
  async webSocketError(ws) { await this.left(ws); }

  async left(ws) {
    const a = ws.deserializeAttachment();
    if (a?.main) {
      ws.serializeAttachment({ ...a, main: false });
      // Tab lain di browser yang sama melanjutkan. Bila tidak ada, musik berhenti sampai ada yang mengambil suara.
      const twin = this.people(ws).findLast((w) => w.deserializeAttachment().id === a.id);
      if (twin) this.claim(twin);
      else if (this.s.playing) { this.setPlaying(false, this.position()); this.s.frozen = true; }
      await this.commit();
    }
    this.broadcast({ t: "people", people: this.roster(ws) }, ws);
    this.report(ws);
  }

  // ---------- daftar ruang ----------
  /** Keterangan untuk daftar ruang, atau null bila ruang ini kosong atau disembunyikan. */
  summary(except) {
    const s = this.s, now = Date.now(), ids = new Set();
    for (const w of this.people(except)) { const a = w.deserializeAttachment(); if (now - (a.seen || 0) < ALIVE) ids.add(a.id); }
    if (!ids.size || !s.listed || !s.code) return null;
    return { name: s.name, people: ids.size, title: s.queue[this.index()]?.title || "", playing: s.playing };
  }
  report(except) {
    if (!this.s.code) return;
    const info = this.summary(except), key = JSON.stringify(info);
    if (key === this.told) return;
    this.told = key;
    this.ctx.waitUntil(this.env.LOBBY.get(this.env.LOBBY.idFromName("lobby")).report(this.s.code, info).catch(() => { this.told = undefined; }));
  }

  people(except) {
    return this.ctx.getWebSockets().filter((w) => w !== except && w.readyState === 1 && w.deserializeAttachment()?.id);
  }
  roster(except) {
    const seen = new Map();
    for (const w of this.people(except)) {
      const a = w.deserializeAttachment();
      seen.set(a.id, { pid: a.pid, name: a.name, device: a.device, main: a.main || !!seen.get(a.id)?.main });
    }
    return [...seen.values()];
  }
  online() { return this.people().some((w) => w.deserializeAttachment().main); }

  /** Keadaan untuk satu koneksi. Id rahasia tidak pernah dikirim ke orang lain. */
  view(ws, online = this.online()) {
    const { main, owner, ...pub } = this.s; // `owner` masih ada di ruang lama
    const a = ws.deserializeAttachment();
    return { ...pub, online, isMain: a.main, me: a.pid };
  }
  claim(ws) {
    const me = ws.deserializeAttachment();
    for (const w of this.people(ws)) {
      const a = w.deserializeAttachment();
      if (a.main) w.serializeAttachment({ ...a, main: false });
    }
    // Simpan posisi lagu supaya perangkat baru melanjutkan dari titik yang sama.
    const resume = this.s.playing || this.s.frozen;
    const pos = this.position();
    ws.serializeAttachment({ ...me, main: true });
    Object.assign(this.s, { main: me.id, mainName: me.name });
    this.s.cue++;
    this.s.silent = "";
    this.setPlaying(resume, pos);
  }

  send(ws, msg) { try { ws.send(JSON.stringify(msg)); } catch {} }
  broadcast(msg, except) {
    const data = JSON.stringify(msg);
    for (const w of this.people(except)) try { w.send(data); } catch {}
  }

  // ---------- keadaan pemutar ----------
  position() { return this.s.playing ? this.s.pos + (Date.now() - this.s.at) / 1000 : this.s.pos; }
  setPlaying(on, pos = this.position()) {
    const online = this.online();
    if (!on || !online) this.s.silent = "";
    Object.assign(this.s, { pos: Math.max(0, pos), at: Date.now(), playing: on && online, frozen: on && !online });
  }
  index() { return this.s.queue.findIndex((x) => x.uid === this.s.current); }
  start(item, playing = true) {
    this.s.current = item ? item.uid : null;
    this.s.playId++;
    this.s.cue++;
    this.s.dur = 0;
    if (this.s.silent !== "muted") this.s.silent = "";
    this.s.ended = false;
    this.setPlaying(!!item && playing, 0);
  }
  /** Pindah lagu. Mengembalikan false bila sudah di ujung antrean. */
  step(dir) {
    const { queue, repeat } = this.s;
    let i = this.index() + dir;
    if (this.s.shuffle && repeat && i >= queue.length && queue.length > 1) {
      // Putaran baru diacak lagi, tanpa memulai dari lagu yang baru saja selesai.
      const next = mix(queue);
      if (next[0].uid === this.s.current) next.push(next.shift());
      this.s.queue = next;
      this.start(next[0]);
      return true;
    }
    if (repeat && queue.length) i = (i + queue.length) % queue.length;
    if (!queue[i]) return false;
    this.start(queue[i]);
    return true;
  }
  finish() { if (!this.step(1)) this.stop(); }
  stop() { this.s.playId++; this.s.cue++; this.s.ended = true; this.setPlaying(false, 0); }

  save() { return this.ctx.storage.put("state", this.s); }
  async commit(note) {
    await this.save();
    const online = this.online();
    for (const w of this.people()) this.send(w, { t: "state", state: this.view(w, online), now: Date.now(), note });
    this.report();
  }

  allow(ws) {
    const now = Date.now();
    const b = this.buckets.get(ws) || { n: 30, at: now };
    b.n = Math.min(30, b.n + ((now - b.at) / 1000) * 5);
    b.at = now;
    this.buckets.set(ws, b);
    if (b.n < 1) return false;
    b.n--;
    return true;
  }

  // ---------- perintah ----------
  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 4000) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== "object") return;
    if (!this.allow(ws)) return this.send(ws, { t: "error", text: "Terlalu cepat. Tunggu sebentar." });

    const me = ws.deserializeAttachment();
    if (m.t === "ping" && me?.id) ws.serializeAttachment({ ...me, seen: Date.now() });
    if (m.t === "ping") return this.send(ws, { t: "pong", c: m.c, now: Date.now() });

    if (m.t === "hello") {
      const id = clean(m.id, 40);
      if (!id) return;
      // `pid` adalah tanda perangkat yang boleh dilihat orang lain. Tab lain di browser yang sama memakai pid yang sama.
      const twin = this.people(ws).map((w) => w.deserializeAttachment()).find((a) => a.id === id);
      ws.serializeAttachment({ id, pid: twin?.pid || uid(), name: clean(m.name, 24) || "Tamu", device: clean(m.device, 40), main: false, seen: Date.now() });
      const fresh = !this.s.main; // ruang baru: nama dan pilihannya datang dari pembuatnya
      if (fresh) this.s.listed = m.room?.listed !== false;
      this.s.name ||= (fresh && clean(m.room?.name, 40)) || `Ruang ${this.s.mainName || clean(m.name, 24) || "Tamu"}`;
      // Orang pertama di ruang menjadi perangkat utama; ia tetap utama saat kembali.
      if (!this.s.main || this.s.main === id) this.claim(ws);
      await this.commit();
      this.broadcast({ t: "people", people: this.roster() });
      return;
    }
    if (!me?.id) return;

    const s = this.s;
    const item = m.uid ? s.queue.find((x) => x.uid === m.uid) : null;
    const who = me.name;

    switch (m.t) {
      case "add": return this.add(ws, m, who);
      case "play":
        if (!s.queue.length || s.playing) return;
        if (!this.online()) this.send(ws, { t: "error", text: "Perangkat utama belum terhubung. Musik lanjut begitu ia kembali." });
        if (this.index() < 0) this.start(s.queue[0]); else this.setPlaying(true);
        return this.commit(`${who} memutar musik`);
      case "pause":
        if (!s.playing && !s.frozen) return;
        this.setPlaying(false);
        return this.commit(me.main && m.away ? `Musik terjeda karena layar ${who} terkunci atau pindah aplikasi` : `${who} menjeda musik`);
      case "seek":
        if (!s.current || !Number.isFinite(m.pos) || m.pos < 0 || m.pos > 86400) return;
        s.cue++;
        s.ended = false;
        this.setPlaying(s.playing || s.frozen, m.pos);
        return this.commit();
      case "next":
        if (!this.step(1)) return this.send(ws, { t: "error", text: "Ini lagu terakhir di antrean." });
        return this.commit(`${who} melewati lagu`);
      case "prev":
        if (!s.current) return;
        if (this.position() > 4 || !this.step(-1)) this.start(s.queue[this.index()], s.playing || s.frozen);
        return this.commit();
      case "jump":
        if (!item) return;
        this.start(item);
        return this.commit(`${who} memutar ${item.title}`);
      case "remove": {
        if (!item) return;
        const i = s.queue.indexOf(item);
        const wasCurrent = item.uid === s.current;
        s.queue.splice(i, 1);
        if (wasCurrent) this.start(s.queue[i] || null, s.playing || s.frozen);
        return this.commit(`${who} menghapus ${item.title}`);
      }
      case "soon": {
        if (!item || item.uid === s.current) return;
        s.queue.splice(s.queue.indexOf(item), 1);
        s.queue.splice(this.index() + 1, 0, item);
        return this.commit(`${item.title} diputar berikutnya`);
      }
      case "move": { // letakkan sebelum lagu `before`, atau di akhir bila null
        if (!item || m.before === item.uid) return;
        const rest = s.queue.filter((x) => x !== item);
        const to = m.before === null ? rest.length : rest.findIndex((x) => x.uid === m.before);
        // Lagu tujuan baru saja dihapus orang lain: kembalikan urutan yang benar ke pengirim.
        if (to < 0) return this.send(ws, { t: "state", state: this.view(ws), now: Date.now(), note: "Antrean baru saja berubah. Coba pindahkan lagi." });
        if (s.queue.indexOf(item) === to) return;
        rest.splice(to, 0, item);
        s.queue = rest;
        return this.commit(`${who} memindahkan ${item.title}`);
      }
      case "shuffle": {
        if (!!m.on === s.shuffle) return;
        s.shuffle = !!m.on;
        if (s.shuffle) {
          // Lagu yang aktif tetap, semua lagu lain (juga yang sudah lewat) diacak sesudahnya.
          s.queue.forEach((x, i) => { x.n = i; });
          const now = s.queue.filter((x) => x.uid === s.current);
          s.queue = [...now, ...mix(s.queue.filter((x) => x.uid !== s.current))];
        } else {
          s.queue.sort((a, b) => a.n - b.n);
          for (const x of s.queue) delete x.n;
        }
        return this.commit(s.shuffle ? `${who} menyalakan mode acak` : `${who} mematikan mode acak`);
      }
      case "repeat":
        s.repeat = !!m.on;
        return this.commit(s.repeat ? "Antrean diulang terus" : "Ulangi dimatikan");
      case "listed":
        s.listed = !!m.on;
        return this.commit(s.listed ? "Ruang ini tampil di daftar ruang" : "Ruang ini disembunyikan dari daftar ruang");
      case "volume":
        if (!Number.isFinite(m.v)) return;
        s.volume = Math.round(Math.min(100, Math.max(0, m.v)));
        return this.commit();
      case "use": { // pilih perangkat yang membunyikan musik; siapa pun boleh
        const same = this.people().filter((w) => w.deserializeAttachment().pid === m.pid);
        if (!same.length) return this.send(ws, { t: "error", text: "Perangkat itu sudah tidak terhubung." });
        if (same.some((w) => w.deserializeAttachment().main)) return;
        const target = same.includes(ws) ? ws : same.at(-1), to = target.deserializeAttachment();
        this.claim(target);
        await this.commit(target === ws ? `Suara sekarang keluar dari perangkat ${who}` : `${who} memindahkan suara ke ${to.name}${to.device ? ` (${to.device})` : ""}`);
        return this.broadcast({ t: "people", people: this.roster() });
      }
      case "release":
        if (!me.main) return;
        ws.serializeAttachment({ ...me, main: false });
        s.main = "-"; // bukan null, supaya tidak otomatis berpindah ke orang berikutnya yang masuk
        this.setPlaying(s.playing);
        await this.commit(`${who} melepas suara. Siapa pun bisa mengambilnya.`);
        return this.broadcast({ t: "people", people: this.roster() });

      case "lyrics": case "lyricsSearch": case "lyricsPick": case "lyricsOffset": case "translate":
        return this.lyrics(ws, m).catch((e) => this.send(ws, { t: "lyricsError", for: m.t, v: m.v, text: e.message?.length < 90 && !/fetch|timeout|abort/i.test(e.message) ? e.message : "Layanan lirik tidak bisa dihubungi. Coba lagi nanti." }));

      case "sound": // minta perangkat utama menyalakan suaranya
        for (const w of this.people()) if (w.deserializeAttachment().main) this.send(w, { t: "sound" });
        return;

      // ----- laporan dari perangkat utama -----
      case "silent":
        if (!me.main || m.playId !== s.playId || !["", "muted", "stuck", "hidden"].includes(m.why) || m.why === s.silent || (m.why && !s.playing)) return;
        s.silent = m.why;
        return this.commit();
      case "at": // posisi sebenarnya (iklan dan buffering membuatnya meleset)
        if (!me.main || m.playId !== s.playId || m.cue !== s.cue || !Number.isFinite(m.pos)) return;
        if (Number.isFinite(m.dur) && m.dur > 0) s.dur = m.dur;
        this.setPlaying(s.playing, m.pos);
        return this.commit();
      case "meta": { // judul dari pemutar, bila pencarian judul di server gagal
        const now = s.queue[this.index()];
        const title = clean(m.title, 200);
        if (!me.main || m.playId !== s.playId || !now || now.title !== NO_TITLE || !title) return;
        now.title = title;
        now.channel = clean(m.channel, 100);
        return this.commit();
      }
      case "ended":
        if (!me.main || m.playId !== s.playId) return;
        this.finish();
        return this.commit();
      case "broken": {
        if (!me.main || m.playId !== s.playId || !s.current) return;
        const title = s.queue[this.index()]?.title;
        const next = s.queue[this.index() + 1];
        if (next) this.start(next, s.playing); else this.stop();
        return this.commit(`${title} tidak bisa diputar di sini, jadi dilewati`);
      }
    }
  }

  /** Jalankan satu kali saja walau diminta beberapa orang bersamaan. */
  once(key, fn) {
    if (!this.jobs.has(key)) this.jobs.set(key, fn().finally(() => this.jobs.delete(key)));
    return this.jobs.get(key);
  }

  async lyrics(ws, m) {
    const kv = this.ctx.storage;
    if (m.t === "lyricsSearch") {
      const q = clean(m.q, 120);
      return this.send(ws, { t: "lyricsFound", items: q ? await searchLyrics(this.env, q) : [] });
    }
    const song = this.s.queue.find((x) => x.videoId === m.v);
    if (!song) return;
    const key = "lyr:" + song.videoId;
    let data = await kv.get(key);

    if (m.t === "lyrics") {
      if (!data || (data.none && Date.now() - data.at > 864e5)) {
        data = await this.once(key, async () => {
          const dur = song.uid === this.s.current ? this.s.dur : 0;
          const got = (await findLyrics(this.env, { ...song, dur })) || { none: true, at: Date.now() };
          await kv.put(key, got);
          return got;
        });
      }
      return this.send(ws, { t: "lyrics", v: song.videoId, data });
    }
    if (m.t === "lyricsPick") {
      if (!Number.isInteger(m.id)) return;
      data = await getLyrics(this.env, m.id);
      if (!data) throw new Error("Lirik itu tidak bisa dibuka.");
      await kv.put(key, data);
      return this.broadcast({ t: "lyrics", v: song.videoId, data });
    }
    if (!data?.lines?.length) return;
    if (m.t === "lyricsOffset") {
      if (!Number.isFinite(m.offset)) return;
      data.offset = Math.round(Math.max(-180, Math.min(180, m.offset)) * 10) / 10;
      await kv.put(key, data);
      return this.broadcast({ t: "lyricsOffset", v: song.videoId, offset: data.offset });
    }
    if (m.t === "translate") {
      if (!Object.hasOwn(LANGS, m.lang)) return;
      const tkey = `tr:${song.videoId}:${data.id}:${m.lang}`;
      let lines = await kv.get(tkey);
      lines ||= await this.once(tkey, async () => {
        const now = Date.now();
        this.translations = this.translations.filter((x) => now - x < 36e5);
        if (this.translations.length >= 40) throw new Error("Terlalu banyak terjemahan di ruang ini. Coba lagi nanti.");
        this.translations.push(now);
        const got = await translate(this.env, data.lines.map((l) => l.x), m.lang);
        await kv.put(tkey, got);
        return got;
      });
      return this.send(ws, { t: "translation", v: song.videoId, id: data.id, lang: m.lang, lines });
    }
  }

  async add(ws, m, who) {
    const s = this.s;
    const reply = (text) => this.send(ws, { t: "added", ok: false, text });
    let got;
    try { got = await resolve(this.env, m.link); } catch (e) { return reply(/^(Audius|SoundCloud|Jatah|Pencarian)/.test(e.message) ? e.message : "Sumber musiknya tidak bisa dihubungi. Coba lagi nanti."); }
    if (got.error) return reply(got.error);
    // Satu lagu hanya boleh ada sekali di antrean.
    const have = new Set(s.queue.map((x) => x.videoId));
    const found = got.items.filter((v) => !have.has(v.videoId) && have.add(v.videoId));
    if (!found.length) return reply(got.items.length > 1 ? "Semua lagu di playlist itu sudah ada di antrean." : `"${got.items[0].title}" sudah ada di antrean.`);
    const room = MAX_QUEUE - s.queue.length;
    if (room <= 0) return reply(`Antrean penuh (maksimal ${MAX_QUEUE} lagu).`);
    const items = found.slice(0, room).map((v) => ({ uid: uid(), ...v, by: who }));
    // Antrean yang sudah habis (berhenti di lagu terakhir) langsung lanjut ke lagu baru.
    const idle = !s.current || s.ended;
    if (s.shuffle) {
      // Lagu baru masuk di tempat acak di antara lagu yang belum diputar.
      let n = Math.max(-1, ...s.queue.map((x) => x.n)) + 1;
      const from = this.index() + 1;
      items.forEach((x, i) => {
        x.n = n++;
        s.queue.splice(idle && !i ? from : from + (idle ? 1 : 0) + Math.floor(Math.random() * (s.queue.length - from + (idle ? 0 : 1))), 0, x);
      });
    } else s.queue.push(...items);
    if (idle) this.start(items[0]);
    this.send(ws, { t: "added", ok: true });
    return this.commit(items.length > 1 ? `${who} menambahkan ${items.length} lagu` : `${who} menambahkan ${items[0].title}`);
  }
}

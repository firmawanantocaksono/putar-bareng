// Satu antarmuka untuk semua sumber musik. YouTube memakai pemutar aslinya; Audius dan SoundCloud
// dibungkus supaya punya fungsi yang sama. Status: -1 belum, 0 selesai, 1 berputar, 2 jeda, 3 memuat, 5 siap.
export const sourceOf = (v) => (/^(au|sc):/.test(v || "") ? v.slice(0, 2) : "yt");
export const SOURCE_NAMES = { yt: "YouTube", au: "Audius", sc: "SoundCloud" };

const script = (w, src, key, done) => w[key] ||= new Promise((ok, fail) => {
  const tag = Object.assign(w.document.createElement("script"), { src });
  // Skrip YouTube memuat skrip kedua. Bila yang kedua gagal tidak ada kabar apa pun, jadi dibatasi waktu
  // dan dibersihkan supaya percobaan berikutnya benar-benar mulai dari awal.
  const giveUp = () => { clearTimeout(timer); tag.remove(); w[key] = null; if (key === "ytLoading" && !w.YT?.loaded) w.YT = undefined; fail(new Error(src)); };
  const timer = setTimeout(giveUp, 8000), good = () => { clearTimeout(timer); ok(); };
  tag.onload = () => done(good, true); tag.onerror = giveUp;
  done(good);
  w.document.head.append(tag);
});
export function loadSource(src, w) {
  if (src === "yt") return script(w, "https://www.youtube.com/iframe_api", "ytLoading", (ok) => { w.onYouTubeIframeAPIReady = ok; });
  if (src === "sc") return script(w, "https://w.soundcloud.com/player/api.js", "scLoading", (ok, loaded) => { if (loaded) ok(); });
  return Promise.resolve();
}

export function createPlayer(src, w, node, song, main, loud, events) {
  if (src === "au") return new AudiusPlayer(w, node, events);
  if (src === "sc") return new SoundCloudPlayer(w, node, song, events);
  return new w.YT.Player(node, {
    width: "100%", height: "100%",
    // Di layar lain videonya hanya mengikuti, jadi tombol bawaan YouTube tidak ditampilkan.
    playerVars: { autoplay: 0, controls: main ? 1 : 0, disablekb: main ? 0 : 1, mute: loud ? 0 : 1, playsinline: 1, rel: 0, origin: location.origin },
    events,
  });
}

class Base {
  constructor(events) { this.ev = events; this.state = -1; this.volume = 100; this.dead = false; }
  set(s) { if (this.dead || s === this.state) return; this.state = s; this.ev.onStateChange({ data: s }); }
  fail(code) { if (!this.dead) this.ev.onError({ data: code }); }
  getPlayerState() { return this.state; }
  getVolume() { return this.volume; }
  isMuted() { return false; }
  unMute() {}
  setPlaybackRate() {}
}

class AudiusPlayer extends Base {
  constructor(w, node, events) {
    super(events);
    this.img = Object.assign(w.document.createElement("img"), { alt: "", className: "art", onerror: () => { this.img.style.visibility = "hidden"; } });
    this.w = w;
    this.make();
    node.replaceWith(this.img); this.img.after(this.a);
    setTimeout(() => { if (!this.dead) events.onReady(); });
  }
  make() {
    const a = this.a = this.w.document.createElement("audio");
    a.preload = "auto";
    a.onplaying = () => this.set(1);
    a.onwaiting = () => { if (!a.paused) this.set(3); };
    a.onpause = () => { if (!a.ended) this.set(2); };
    a.onended = () => this.set(0);
    a.onerror = () => { if (a === this.a) this.fail(5); };
    a.volume = this.volume / 100;
  }
  /** Ganti elemen audio. Elemen yang sudah masuk Web Audio tidak bisa dikeluarkan lagi. */
  swap() { const old = this.a; old.onpause = old.onended = old.onplaying = old.onwaiting = null; old.pause(); this.make(); old.replaceWith(this.a); old.removeAttribute("src"); old.load(); this.ctx?.close(); this.ctx = null; }
  /** Redam penyanyi: suara yang sama di kiri dan kanan (biasanya vokal) saling menghapus, bas dikembalikan. */
  filter() {
    const c = this.ctx = new this.w.AudioContext(), src = c.createMediaElementSource(this.a);
    const gain = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
    const split = c.createChannelSplitter(2), minus = gain(-1), side = gain(0.65), low = c.createBiquadFilter(), bass = gain(0.6), cap = c.createDynamicsCompressor();
    // Pembatas, supaya suara keras tidak pecah.
    cap.threshold.value = -3; cap.knee.value = 0; cap.ratio.value = 20; cap.attack.value = 0.002; cap.release.value = 0.1;
    low.type = "lowpass"; low.frequency.value = 130;
    side.channelCount = 1; side.channelCountMode = "explicit";
    low.channelCount = 1; low.channelCountMode = "explicit";
    src.connect(split); split.connect(side, 0); split.connect(minus, 1); minus.connect(side);
    src.connect(low); low.connect(bass);
    side.connect(cap); bass.connect(cap); cap.connect(c.destination);
    c.resume().catch(() => {});
  }
  isMuted() { return !!this.ctx && this.ctx.state !== "running"; }
  unMute() { this.ctx?.resume().catch(() => {}); }
  setPlaybackRate(r) { this.a.playbackRate = r; }
  load({ song, startSeconds, karaoke }) {
    if (!!karaoke !== !!this.ctx) {
      if (this.ctx) this.swap();
      else { this.a.crossOrigin = "anonymous"; this.filter(); }
    }
    this.state = -1;
    this.img.style.visibility = song.art ? "" : "hidden";
    if (song.art) this.img.src = song.art;
    this.a.src = `https://api.audius.co/v1/tracks/${song.videoId.slice(3)}/stream?app_name=PutarBareng`;
    if (startSeconds > 1) this.a.addEventListener("loadedmetadata", () => { this.a.currentTime = startSeconds; }, { once: true });
  }
  loadVideoById(o) { this.load(o); this.playVideo(); }
  cueVideoById(o) { this.load(o); this.state = 5; }
  playVideo() { this.a.play().catch(() => {}); }
  pauseVideo() { this.a.pause(); }
  seekTo(s) { this.a.currentTime = s; }
  setVolume(v) { this.volume = v; this.a.volume = v / 100; }
  getCurrentTime() { return this.a.currentTime; }
  getDuration() { return Number.isFinite(this.a.duration) ? this.a.duration : 0; }
  destroy() { this.dead = true; this.a.pause(); this.a.removeAttribute("src"); this.a.load(); this.ctx?.close(); }
}

class SoundCloudPlayer extends Base {
  constructor(w, node, song, events) {
    super(events);
    this.pos = this.at = this.dur = 0; this.want = null; this.id = song.videoId;
    const f = Object.assign(w.document.createElement("iframe"), { allow: "autoplay; encrypted-media", title: "Pemutar SoundCloud", src: "https://w.soundcloud.com/player/?" + new URLSearchParams({ url: this.url(song.videoId), auto_play: "false", visual: "true", show_comments: "false", hide_related: "true" }) });
    node.replaceWith(f);
    const E = w.SC.Widget.Events, x = this.x = w.SC.Widget(f);
    let first = true;
    x.bind(E.READY, () => { if (this.dead) return; this.measure(); if (first) { first = false; events.onReady(); } });
    x.bind(E.PLAY, () => {
      if (this.dead) return;
      this.measure();
      if (this.want > 1) x.seekTo(this.want * 1000);
      this.want = null; this.set(1);
    });
    x.bind(E.PLAY_PROGRESS, (d) => { this.pos = d.currentPosition / 1000; this.at = Date.now(); });
    x.bind(E.PAUSE, () => { if (!(this.dur && this.pos > this.dur - 0.5)) this.set(2); });
    x.bind(E.FINISH, () => this.set(0));
    x.bind(E.ERROR, () => this.fail(100));
  }
  url(v) { return "https://api.soundcloud.com/tracks/" + v.slice(3); }
  measure() { this.x.getDuration((ms) => { this.dur = (ms || 0) / 1000; }); this.x.setVolume(this.volume); }
  load(o, play) {
    this.pos = this.want = o.startSeconds || 0; this.at = Date.now(); this.state = play ? 3 : 5;
    if (this.id === o.song.videoId) { if (play) this.x.play(); return; }
    this.id = o.song.videoId; this.dur = 0;
    this.x.load(this.url(this.id), { auto_play: play, visual: true, show_comments: false, hide_related: true, callback: () => { if (!this.dead) this.measure(); } });
  }
  loadVideoById(o) { this.load(o, true); }
  cueVideoById(o) { this.load(o, false); }
  playVideo() { this.x.play(); }
  pauseVideo() { this.x.pause(); }
  seekTo(s) { this.pos = s; this.at = Date.now(); if (this.state === 1) this.x.seekTo(s * 1000); else this.want = s; }
  setVolume(v) { this.volume = v; this.x.setVolume(v); }
  getCurrentTime() { return this.state === 1 ? this.pos + Math.min(1, (Date.now() - this.at) / 1000) : this.pos; }
  getDuration() { return this.dur; }
  destroy() { this.dead = true; }
}

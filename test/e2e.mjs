// Uji ujung ke ujung dengan YouTube tiruan: `npm test`
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync } from "node:fs";
import { chromium } from "playwright";

const SHOTS = new URL("./shots/", import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const PORT = +process.env.PORT || 8799, FAKE = PORT - 1, BASE = `http://localhost:${PORT}`;
const TITLES = { aaaaaaaaab1: "Pagi Cerah", aaaaaaaaaa9: "Judul Baru", aaaaaaaaaa1: "Senja di Kota Tua", aaaaaaaaaa2: "Jalan Pulang (Official Music Video)", aaaaaaaaaa3: "Hujan Bulan Desember <b>Live</b>", aaaaaaaaaa4: "Rindu Setengah Mati" };
const LRC = Array.from({ length: 20 }, (_, i) => `[00:${String(i * 5).padStart(2, "0")}.00]baris uji ${i}`).join("\n");
const REC = { id: 7, trackName: "Senja di Kota Tua", artistName: "Kanal Contoh", duration: 100, syncedLyrics: LRC, plainLyrics: "x" };
let lrcHits = 0, trHits = 0;
const fake = createServer((q, r) => {
  const u = new URL(q.url, "http://x"), out = (d) => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify(d)); };
  const AU = { id: "AbC12", title: "Kopi Pagi", user: { name: "Band Uji" }, artwork: { "480x480": "https://i.ytimg.com/a.jpg" }, access: { stream: true } };
  if (u.pathname === "/au/tracks/search") return out({ data: [AU, { ...AU, id: "Kunci1", title: "Terkunci", is_stream_gated: true, access: { stream: false } }] });
  if (u.pathname === "/au/tracks/AbC12" || u.pathname === "/au/resolve") return out({ data: AU });
  if (u.pathname === "/sc") return /sets/.test(u.searchParams.get("url")) ? out({ html: "url=https%3A%2F%2Fapi.soundcloud.com%2Fplaylists%2F5" }) : out({ title: "Sore by Band SC", author_name: "Band SC", thumbnail_url: "https://i.ytimg.com/b.jpg", html: '<iframe width="100%" src="https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F777&show_artwork=true">' });
  if (u.pathname === "/yt/search" && /karaoke/.test(u.searchParams.get("q"))) { karHits++; return out({ items: /Senja/.test(u.searchParams.get("q")) ? [["karaoke0001", "Lagu Lain (Karaoke)"], ["karaoke0002", "Senja di Kota Tua cover"], ["karaoke0003", "Senja di Kota Tua (Karaoke) Female Key"], ["karaoke0004", "Kanal Contoh - Senja di Kota Tua (Karaoke Version)"]].map(([videoId, title]) => ({ id: { videoId }, snippet: { title, channelTitle: "Kanal Karaoke" } })) : [] }); }
  if (u.pathname === "/yt/search") return out({ items: [{ id: { videoId: "aaaaaaaaaa4" }, snippet: { title: "Rindu &amp; Setengah Mati", channelTitle: "Kanal YT" } }, { id: { videoId: "aaaaaaaaaa9" }, snippet: { title: "Judul Baru", channelTitle: "Kanal YT" } }] });
  if (u.pathname === "/lrc/search") { lrcHits++; const s = [...u.searchParams.values()].join(" "); return out(/lain/.test(s) ? [{ ...REC, id: 8, trackName: "Versi Lain" }] : /Senja/.test(s) ? [{ ...REC, id: 9, duration: 180 }, REC] : []); }
  if (u.pathname === "/lrc/get/8") return out({ ...REC, id: 8, trackName: "Versi Lain", syncedLyrics: "[00:00.00]versi lain" });
  if (u.pathname === "/mm") { trHits++; return out({ responseStatus: 200, responseData: { translatedText: u.searchParams.get("q").replace(/baris uji/g, "test line") } }); }
  const v = decodeURIComponent(q.url).match(/watch\?v=([\w-]{11})/)?.[1];
  if (v === "blocked0000") { r.writeHead(401); return r.end(); }
  if (v === "gagal000000") { r.writeHead(500); return r.end(); }
  if (!TITLES[v]) { r.writeHead(404); return r.end(); }
  r.end(JSON.stringify({ title: TITLES[v], author_name: "Kanal Contoh" }));
}).listen(FAKE);
const state = "/tmp/pb-state-" + PORT; rmSync(state, { recursive: true, force: true });
const dev = spawn("npx", ["wrangler", "dev", "--local", "--port", String(PORT), "--inspector-port", String(PORT - 2), "--persist-to", state, "--var", `OEMBED_URL:http://localhost:${FAKE}/oembed`, "--var", "YOUTUBE_API_KEY:uji", "--var", `YT_API_URL:http://localhost:${FAKE}/yt`, "--var", `AUDIUS_URL:http://localhost:${FAKE}/au`, "--var", `SOUNDCLOUD_URL:http://localhost:${FAKE}/sc`, "--var", `LRCLIB_URL:http://localhost:${FAKE}/lrc`, "--var", `MYMEMORY_URL:http://localhost:${FAKE}/mm`], { detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" } });
let log = ""; dev.stdout.on("data", (d) => log += d); dev.stderr.on("data", (d) => log += d);

const YT = `window.YT={Player:class{constructor(id,o){this.o=o;this.m=!!o.playerVars.mute||localStorage.ytm==='1';this.s=-1;this.p=0;this.d=100;this.v=100;this.calls=[];window.fakePlayer=this;const f=document.createElement('iframe');id.replaceWith(f);this.f=f;this.r=1;setInterval(()=>{const n=Date.now();if(this.s===1)this.p+=(n-(this.at||n))/1000*this.r;this.at=n},50);setTimeout(()=>o.events.onReady({target:this}),20)}
set(s){this.s=s;setTimeout(()=>this.o.events.onStateChange({data:s}),10)}
loadVideoById(a){this.vid=a.videoId;this.p=a.startSeconds||0;this.set(1)}cueVideoById(a){this.vid=a.videoId;this.p=a.startSeconds||0;this.set(5)}
mute(){this.m=true}unMute(){this.m=false}isMuted(){return this.m}playVideo(){this.set(window.blockPlay?-1:1)}pauseVideo(){this.set(2)}seekTo(p){this.p=p}setPlaybackRate(r){this.r=r}setVolume(v){this.v=v}getVolume(){return this.v}getPlayerState(){return this.s}getCurrentTime(){return this.p}getDuration(){return this.d}getVideoData(){return{video_id:this.vid,title:"Judul dari pemutar",author:"Kanal"}}destroy(){this.s=-9;this.f.remove();window.fakePlayer=null}}};onYouTubeIframeAPIReady()`;

// Audio hening 60 detik dan widget SoundCloud tiruan
const WAV = Buffer.alloc(44 + 480000, 128); WAV.write("RIFF"); WAV.writeUInt32LE(480036, 4); WAV.write("WAVEfmt ", 8); WAV.writeUInt32LE(16, 16); WAV.writeUInt16LE(1, 20); WAV.writeUInt16LE(1, 22); WAV.writeUInt32LE(8000, 24); WAV.writeUInt32LE(8000, 28); WAV.writeUInt16LE(1, 32); WAV.writeUInt16LE(8, 34); WAV.write("data", 36); WAV.writeUInt32LE(480000, 40);
const SC = `window.SC={Widget:Object.assign((f)=>{const h={},w=window.fakeSC={src:f.src,p:0,on:false,v:0,fire:(e,d)=>h[e]?.(d),bind:(e,g)=>{h[e]=g},getDuration:(c)=>c(90000),setVolume:(v)=>{w.v=v},seekTo:(ms)=>{w.p=ms},load:(u,o)=>{w.src=u;w.p=0;if(o.auto_play)w.play();o.callback?.()},play:()=>{w.on=true;h.play?.()},pause:()=>{w.on=false;h.pause?.()}};setInterval(()=>{if(w.on){w.p+=100;h.prog?.({currentPosition:w.p})}},100);setTimeout(()=>h.ready?.(),30);return w},{Events:{READY:"ready",PLAY:"play",PLAY_PROGRESS:"prog",PAUSE:"pause",FINISH:"end",ERROR:"err"}})}`;
let n = 0, bad = 0, karHits = 0, browser;
const until = async (label, fn, tries = 50) => {
  n++;
  for (let i = 0; i < tries; i++) { try { if (await fn()) return console.log("ok   " + label); } catch {} await new Promise((r) => setTimeout(r, 100)); }
  bad++; console.log("GAGAL " + label);
};
const errors = [];
async function person(name, path, opt = {}) {
  const ctx = await browser.newContext(opt);
  await ctx.route("https://www.youtube.com/iframe_api", (r) => r.fulfill({ contentType: "text/javascript", body: YT }));
  await ctx.route("https://i.ytimg.com/**", (r) => r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9"><rect width="16" height="9" fill="#7a4a5c"/></svg>' }));
  await ctx.route("https://api.audius.co/**", (r) => r.fulfill({ contentType: "audio/wav", headers: { "accept-ranges": "bytes", "access-control-allow-origin": "*" }, body: WAV }));
  await ctx.route("https://w.soundcloud.com/player/api.js", (r) => r.fulfill({ contentType: "text/javascript", body: SC }));
  await ctx.route("https://w.soundcloud.com/player/?**", (r) => r.fulfill({ contentType: "text/html", body: "<body>" }));
  await ctx.route("https://fonts.g*/**", (r) => r.abort());
  const p = await ctx.newPage(); p.setDefaultTimeout(6000);
  p.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  await p.goto(BASE + path);
  p.enter = async () => { await p.fill("#name", name); await p.click("#joinForm button"); await p.waitForSelector("#app:not([hidden])"); };
  p.yt = (f) => p.evaluate(`(()=>{const y=window.fakePlayer||window.documentPictureInPicture?.window?.document.querySelector('iframe')?.contentWindow.fakePlayer;return y&&(${f})})()`);
  p.add = async (l) => { await p.fill("#q", l); await p.click("#addBtn"); };
  return p;
}
try {
  for (let i = 0; i < 300; i++) { try { if ((await fetch(BASE + "/api/config")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  const ani = await person("Ani", "/", { viewport: { width: 1280, height: 800 } });
  await ani.screenshot({ path: SHOTS + "home.png" });
  await until("daftar ruang kosong dijelaskan", async () => (await ani.textContent("#noRooms")).includes("Belum ada ruang"));
  await ani.fill("#roomName", "Musik <b>Kantor</b>"); await ani.click("#create"); await until("nama diminta sebelum masuk", async () => (await ani.isVisible("#homeMsg")) && !(await ani.isVisible("#app")));
  await ani.fill("#myName", "Ani"); await ani.click("#create"); await ani.waitForURL(/\/r\//);
  const path = new URL(ani.url()).pathname;
  // Skrip kedua YouTube gagal dimuat sekali: berjalan bersamaan dengan uji lain karena menunggu batas waktu.
  const dodi = await person("Dodi", "/r/ruangmacet22"); let asked = 0;
  await dodi.route("https://www.youtube.com/iframe_api", (r) => r.fulfill({ contentType: "text/javascript", body: asked++ ? "if(window.YT)throw Error('YT lama masih ada');" + YT : "window.YT={loading:1,loaded:0}" }));
  await dodi.enter(); await dodi.add("https://youtu.be/aaaaaaaaaa2");
  await until("ruang baru memakai namanya", async () => (await ani.textContent("#roomTitle")) === "Musik <b>Kantor</b>");
  await until("pembuat ruang menjadi perangkat utama", async () => (await ani.textContent("#where")).includes("di perangkat ini"));
  const budi = await person("Budi", path, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await budi.enter();
  await until("tamu menjadi remote", async () => (await budi.textContent("#where")).includes("Ani") && !(await budi.isVisible("#take")));

  await budi.add("https://youtu.be/aaaaaaaaaa1?si=x");
  await until("lagu dari tamu berbunyi di perangkat utama", () => ani.yt("y.vid==='aaaaaaaaaa1'&&y.s===1"));
  await until("video tampil di remote tanpa suara", () => budi.yt("y.vid==='aaaaaaaaaa1'&&y.s===1&&y.m"));
  await until("perangkat utama tetap bersuara", () => ani.yt("!y.m"));
  await budi.yt("y.p=70,1"); await until("video remote kembali seiring", async () => Math.abs((await budi.yt("y.p")) - (await ani.yt("y.p"))) < 1.5);
  await budi.click("#video"); await until("video bisa dimatikan di satu layar", async () => !(await budi.yt("true")) && (await budi.isVisible("#cover")));
  await budi.click("#video"); await until("video bisa ditampilkan lagi", () => budi.yt("y.s===1&&y.m"));
  await budi.add("https://www.youtube.com/watch?v=aaaaaaaaaa1"); await until("lagu yang sama ditolak", async () => (await budi.textContent("#addMsg")).includes("sudah ada") && (await budi.locator("#queue li").count()) === 1);
  await ani.add("https://www.youtube.com/watch?v=aaaaaaaaaa2&list=RDxxxxxxxxxxx");
  await until("kolom dikosongkan setelah menambah", async () => (await ani.inputValue("#q")) === "");
  await budi.add("https://music.youtube.com/watch?v=aaaaaaaaaa3");
  await until("antrean sama di semua perangkat", async () => (await ani.locator("#queue li").count()) === 3 && (await budi.locator("#queue li").count()) === 3);
  await until("judul ditampilkan sebagai teks", async () => (await budi.locator("#queue b b").count()) === 0);
  await budi.add("https://example.com/x");
  await until("link lain ditolak", async () => (await budi.textContent("#addMsg")).includes("tidak dikenali"));
  await budi.add("https://youtu.be/blocked0000");
  await until("video yang dilarang embed ditolak", async () => (await budi.textContent("#addMsg")).includes("tidak mengizinkan"));

  await budi.click("#play"); await until("remote menjeda", async () => (await ani.yt("y.s===2")) && (await budi.yt("y.s===2")));
  await budi.click("#play"); await until("remote memutar lagi", () => ani.yt("y.s===1"));
  await budi.evaluate("(()=>{const s=document.getElementById('volume');s.value=35;s.oninput()})()");
  await until("remote mengatur volume", () => ani.yt("y.v===35"));
  await until("durasi sampai ke remote", async () => (await budi.textContent("#dur")) === "1:40");
  await budi.evaluate("(()=>{const s=document.getElementById('seek');s.value=60;s.oninput();s.onchange()})()");
  await until("remote menggeser posisi", () => ani.yt("y.p>=59&&y.p<66"));
  await ani.yt("y.p=20,1");
  await until("posisi remote mengikuti perangkat utama", async () => { const v = +(await budi.inputValue("#seek")); return v >= 19 && v < 27; });
  await ani.yt("y.set(2),1");
  await until("jeda di video terlihat di remote", async () => (await budi.getAttribute("#play", "aria-label")) === "Putar");
  await budi.click("#play"); await until("lanjut lagi", () => ani.yt("y.s===1"));
  await ani.screenshot({ path: SHOTS + "utama.png" }); await budi.screenshot({ path: SHOTS + "remote.png", fullPage: true });

  await ani.yt("y.set(0),1"); await until("lagu selesai, lanjut ke berikutnya", () => ani.yt("y.vid==='aaaaaaaaaa2'&&y.s===1"));
  await ani.yt("y.o.events.onError({data:150}),1"); await until("video rusak dilewati", () => ani.yt("y.vid==='aaaaaaaaaa3'"));
  await ani.yt("y.set(0),1"); await until("berhenti di akhir antrean", async () => (await budi.getAttribute("#play", "aria-label")) === "Putar");
  await budi.add("https://youtube.com/shorts/aaaaaaaaaa4"); await until("lagu baru setelah antrean habis langsung diputar", () => ani.yt("y.vid==='aaaaaaaaaa4'&&y.s===1"));
  await budi.locator("#queue .pick").first().click(); await until("pilih lagu dari antrean", () => ani.yt("y.vid==='aaaaaaaaaa1'"));
  await budi.locator("#queue li").nth(3).locator(".icon").first().click(); await until("putar berikutnya", async () => (await ani.locator("#queue li").nth(1).textContent()).includes("Rindu"));
  await ani.locator("#queue li").first().locator(".icon").click(); await until("hapus lagu yang aktif lanjut ke berikutnya", () => ani.yt("y.vid==='aaaaaaaaaa4'"));

  await ani.reload();
  await until("perangkat utama pergi: remote diberi tahu", async () => (await budi.textContent("#where")).includes("Belum ada") && (await budi.isVisible("#take")));
  await ani.enter(); await until("perangkat utama kembali: musik lanjut", () => ani.yt("y.vid==='aaaaaaaaaa4'&&y.s===1"));
  await ani.click("#release"); await until("suara dilepas", async () => (await budi.isVisible("#take")) && (await ani.yt("y.m")));
  await budi.click("#take"); await until("suara pindah ke perangkat lain", () => budi.yt("y.vid==='aaaaaaaaaa4'&&y.s===1&&!y.m"));
  await ani.click("#pick");
  await until("daftar perangkat berisi nama dan jenisnya", async () => (await ani.locator(".dev").count()) === 2 && /Ani.*Linux.*perangkat ini/.test(await ani.locator(".dev").filter({ hasText: "Ani" }).textContent()) && (await ani.locator(".dev.on").textContent()).includes("Budi"));
  await until("daftar perangkat tidak tertutup bilah pemutar", () => ani.evaluate("document.getElementById('devices').getBoundingClientRect().bottom<=document.querySelector('footer').getBoundingClientRect().top"));
  await ani.screenshot({ path: SHOTS + "perangkat.png" });
  await ani.locator(".dev", { hasText: "Ani" }).locator("button").click(); await ani.click("#pick"); await until("daftar perangkat bisa ditutup", async () => !(await ani.isVisible("#devices")));
  await until("suara kembali ke pembuat ruang", async () => (await ani.yt("y.s===1&&!y.m")) && (await budi.yt("y.m")));

  await budi.add("https://youtu.be/gagal000000"); await until("lagu tanpa judul tetap masuk", async () => (await budi.locator("#queue li").last().textContent()).includes("Video YouTube"));
  await budi.locator("#queue .pick").last().click(); await until("judul dilengkapi dari pemutar", async () => (await budi.textContent("#title")) === "Judul dari pemutar");

  const cici = await person("Cici", path); await cici.enter();
  await cici.click("#pick"); await until("perangkat baru muncul di daftar", async () => (await cici.locator(".dev").count()) === 3);
  const wasAt = await ani.yt("y.p");
  await cici.locator(".dev", { hasText: "Budi" }).locator("button").click();
  await until("orang ketiga memindahkan suara ke perangkat lain", async () => (await budi.yt("y.s===1&&!y.m")) && (await ani.yt("y.m")) && (await cici.yt("y.m")));
  await until("lagu lanjut dari posisi yang sama", async () => { const p = await budi.yt("y.p"); return p >= wasAt - 1 && p < wasAt + 8; });
  await budi.click("#pick"); await until("hanya satu perangkat yang aktif", async () => (await budi.locator(".dev.on").count()) === 1 && (await budi.locator(".dev.on").textContent()).includes("Budi"));
  await budi.locator("#devices").scrollIntoViewIfNeeded(); await budi.screenshot({ path: SHOTS + "perangkat-hp.png" });
  await budi.locator(".dev", { hasText: "Ani" }).locator("button").click(); await until("suara dikembalikan dari HP", async () => (await ani.yt("y.s===1&&!y.m")) && (await budi.yt("y.m")));
  await ani.click("#pick"); await cici.context().close(); await until("perangkat yang pergi hilang dari daftar", async () => (await ani.locator(".dev").count()) === 2); await ani.click("#pick");

  // Lirik, terjemahan, picture in picture
  await budi.add("https://youtu.be/aaaaaaaaaa1"); await until("lagu berlirik masuk", async () => (await ani.locator("#queue .pick", { hasText: "Senja" }).count()) > 0);
  await new Promise((r) => setTimeout(r, 500)); const hitsBefore = lrcHits;
  await ani.locator("#queue .pick", { hasText: "Senja" }).first().click();
  await until("lirik muncul di semua perangkat", async () => (await ani.locator("#lines .ln").count()) === 20 && (await budi.locator("#lines .ln").count()) === 20);
  await until("lirik diambil sekali untuk satu ruang", () => lrcHits <= hitsBefore + 1);
  await budi.locator("#lines .ln").nth(10).click();
  await until("klik baris lirik melompat ke bagian itu", () => ani.yt("y.p>=49&&y.p<56"));
  await until("baris aktif mengikuti lagu di remote", async () => /baris uji 1[01]/.test(await budi.textContent("#lines .on")));
  await budi.selectOption("#lang", "en");
  await until("terjemahan tampil hanya untuk yang memilih", async () => (await budi.locator("#lines i").count()) === 20 && (await ani.locator("#lines i").count()) === 0);
  const before = trHits; await ani.selectOption("#lang", "en");
  await until("terjemahan kedua memakai hasil tersimpan", async () => (await ani.locator("#lines i").count()) === 20 && trHits === before);
  await ani.screenshot({ path: SHOTS + "lirik.png" }); await budi.screenshot({ path: SHOTS + "lirik-hp.png", fullPage: true });
  await budi.click("#fix summary"); await budi.click("#later");
  await until("geser waktu lirik berlaku untuk semua", async () => (await ani.textContent("#offset")) === "+0,5 dtk");
  const popup = ani.context().waitForEvent("page", { timeout: 5000 }).catch(() => null);
  await ani.click("#pip"); const w2 = await popup;
  await until("jendela picture in picture berisi lirik", async () => (await ani.evaluate("documentPictureInPicture.window?.document.querySelectorAll('.ln').length")) === 20);
  await ani.evaluate("documentPictureInPicture.window.document.getElementById('pp').click()"); await until("jeda dari jendela picture in picture", () => ani.yt("y.s===2"));
  if (w2) await w2.setViewportSize({ width: 380, height: 420 }).then(() => w2.waitForTimeout(400)).then(() => w2.screenshot({ path: SHOTS + "pip.png" })).catch(() => {});
  const inPip = (f) => ani.evaluate(`(()=>{const w=documentPictureInPicture.window,v=w.document.querySelector('iframe')?.contentWindow.fakePlayer;return ${f}})()`);
  await ani.evaluate("documentPictureInPicture.window.document.getElementById('pp').click()"); await until("putar lagi dari jendela kecil", () => ani.yt("y.s===1"));
  await ani.selectOption("#pipMode", "video");
  await until("video pindah ke jendela kecil dan lanjut dari posisi yang sama", async () => (await inPip("v&&v.s===1&&v.vid==='aaaaaaaaaa1'&&v.p>=49")) && (await ani.evaluate("!window.fakePlayer")) && (await ani.isVisible("#blank")));
  await budi.click("#play"); await until("remote mengendalikan video di jendela kecil", () => inPip("v.s===2")); await budi.click("#play"); await until("lanjut lagi di jendela kecil", () => inPip("v.s===1"));
  if (w2) await w2.setViewportSize({ width: 480, height: 380 }).then(() => w2.screenshot({ path: SHOTS + "pip-video.png" })).catch(() => {});
  await ani.evaluate("documentPictureInPicture.window.document.getElementById('pm').click()");
  await until("ganti ke lirik dari jendela kecil", async () => (await inPip("w.document.querySelectorAll('.ln').length")) === 20 && (await ani.evaluate("window.fakePlayer?.s===1")) && (await ani.inputValue("#pipMode")) === "lyrics");
  await ani.selectOption("#pipMode", "video"); await until("kembali ke video", () => inPip("v&&v.s===1"));
  await ani.click("#pip"); await until("video kembali ke halaman saat jendela ditutup", () => ani.evaluate("window.fakePlayer?.s===1&&!documentPictureInPicture.window"));
  await ani.selectOption("#pipMode", "lyrics"); await ani.click("#pip"); await until("jendela lirik bisa dibuka lagi", async () => !!(await ani.evaluate("documentPictureInPicture.window")));
  await ani.click("#pip"); await until("jendela picture in picture ditutup", async () => (await ani.evaluate("documentPictureInPicture.window")) === null);
  await budi.fill("#lyq", "versi lain"); await budi.click("#lyForm button"); await budi.click("#lyResults button");
  await until("lirik pilihan berlaku untuk semua", async () => (await ani.textContent("#lines")).includes("versi lain"));

  // Sumber lain
  await budi.fill("#q", "judul baru"); await until("YouTube menjadi pilihan utama", async () => (await budi.inputValue("#src")) === "yt"); await budi.press("#q", "Enter");
  await until("cari judul di YouTube", async () => (await budi.locator("#results .song").count()) === 2 && (await budi.textContent("#results")).includes("Hasil dari YouTube"));
  await budi.locator("#results .pick", { hasText: "Judul Baru" }).click(); await until("hasil YouTube masuk antrean", async () => (await ani.textContent("#queue")).includes("Judul Baru"));
  await budi.fill("#q", "kopi"); await budi.selectOption("#src", "au"); await until("pencarian Audius tanpa lagu terkunci", async () => (await budi.locator("#results .song").count()) === 1);
  await budi.click("#results .pick"); await budi.click("#results > button"); await until("lagu Audius masuk antrean", async () => (await ani.textContent("#queue")).includes("Kopi Pagi"));
  await ani.locator("#queue .pick", { hasText: "Kopi Pagi" }).click();
  const au = (f) => ani.evaluate(`(()=>{const a=document.querySelector("#screen audio");return a&&(${f})})()`);
  await until("lagu Audius berbunyi hanya di perangkat utama", async () => (await au("!a.paused&&a.currentTime>0.3")) && !(await budi.evaluate("!!document.querySelector('audio')")) && (await budi.isVisible("#cover")));
  await budi.click("#play"); await until("remote menjeda Audius", () => au("a.paused")); await budi.click("#play"); await until("Audius lanjut", () => au("!a.paused"));
  await budi.evaluate("(()=>{const s=document.getElementById('seek');s.value=40;s.oninput();s.onchange()})()"); await until("menggeser posisi Audius", () => au("a.currentTime>=39&&a.currentTime<46"));
  await budi.add("https://audius.co/banduji/kopi-pagi"); await until("link Audius yang sama ditolak", async () => (await budi.textContent("#addMsg")).includes("sudah ada"));
  await budi.add("https://soundcloud.com/band/sets/album"); await until("playlist SoundCloud ditolak dengan jelas", async () => (await budi.textContent("#addMsg")).includes("satu lagu"));
  await budi.add("https://open.spotify.com/track/abc"); await until("link Spotify dijelaskan", async () => (await budi.textContent("#addMsg")).includes("Spotify tidak mengizinkan"));
  await budi.add("https://soundcloud.com/band-sc/sore?utm=x"); await until("lagu SoundCloud masuk", async () => (await ani.textContent("#queue")).includes("Sore"));
  await ani.locator("#queue .pick", { hasText: "Sore" }).click();
  await until("SoundCloud berputar di perangkat utama", async () => (await ani.evaluate("window.fakeSC?.on&&window.fakeSC.v===35&&fakeSC.src.includes('777')")) && !(await budi.evaluate("!!window.SC")));
  await budi.click("#play"); await until("remote menjeda SoundCloud", () => ani.evaluate("!fakeSC.on")); await budi.click("#play"); await until("SoundCloud lanjut", () => ani.evaluate("fakeSC.on"));
  await ani.screenshot({ path: SHOTS + "sumber.png" });
  await ani.locator("#queue .pick").first().click(); await until("kembali ke YouTube", async () => (await ani.yt("y.s===1&&!y.m")) && (await budi.yt("y.s===1&&y.m")));

  // Ubah urutan antrean
  const order = (p) => p.evaluate("[...document.querySelectorAll('#queue li')].map((n) => n.dataset.uid).join()");
  const same = async (want) => (await order(ani)) === want && (await order(budi)) === want;
  const shifted = (list, from, to) => { const l = list.split(","); l.splice(to, 0, l.splice(from, 1)[0]); return l.join(); };
  const grips = (p) => p.locator("#queue .grip");
  const at = async (p, n) => { const b = await grips(p).nth(n).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  let list = await order(ani); const total = list.split(",").length;
  await grips(ani).nth(0).evaluate((n) => n.scrollIntoView({ block: "center" }));
  let a = await at(ani, 1), z = await at(ani, 3);
  await ani.mouse.move(a.x, a.y); await ani.mouse.down(); await ani.mouse.move(a.x, a.y + 20); await ani.mouse.move(z.x, z.y + 8, { steps: 6 });
  await ani.waitForTimeout(200); await ani.screenshot({ path: SHOTS + "urutan.png" });
  await ani.mouse.up(); list = shifted(list, 1, 3);
  await until("geser lagu dengan mouse mengubah urutan di semua layar", () => same(list));
  await until("klik setelah menggeser tidak membuka tombol naik/turun", async () => (await ani.locator("#queue .up").count()) === 0);
  await until("lagu yang diputar tidak terganggu", async () => (await ani.yt("y.s===1")) && (await ani.locator("#queue li").first().getAttribute("aria-current")) === "true");

  await grips(budi).nth(2).evaluate((n) => n.scrollIntoView({ block: "center" }));
  const cdp = await budi.context().newCDPSession(budi), touch = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: a.x, y }] });
  a = await at(budi, 3); z = await at(budi, 1);
  await touch("touchStart", a.y); for (let i = 1; i <= 6; i++) await touch("touchMove", a.y + ((z.y - 8 - a.y) * i) / 6);
  await budi.waitForTimeout(200); await budi.screenshot({ path: SHOTS + "urutan-hp.png" });
  await touch("touchEnd"); list = shifted(list, 3, 1);
  await until("geser lagu dengan jari di HP", () => same(list));

  await grips(budi).nth(1).tap(); await budi.locator("#queue .down").tap(); list = shifted(list, 1, 2);
  await until("tombol turun memindahkan satu langkah", () => same(list));
  await budi.screenshot({ path: SHOTS + "urutan-tombol.png" });
  await budi.locator("#queue .up").tap(); list = shifted(list, 2, 1); await until("tombol naik memindahkan satu langkah", () => same(list));
  await grips(budi).nth(1).tap(); await until("tombol naik/turun bisa ditutup", async () => (await budi.locator("#queue .up").count()) === 0);
  await until("pesan singkat tidak menghalangi lagu di bawahnya", () => budi.evaluate("(()=>{const t=document.getElementById('toast'),r=t.getBoundingClientRect();return r.width>0&&!t.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()"));
  await grips(ani).nth(total - 2).focus(); await ani.keyboard.press("ArrowDown"); list = shifted(list, total - 2, total - 1);
  await until("panah keyboard memindahkan ke paling akhir", () => same(list));
  await ani.keyboard.press("ArrowUp"); list = shifted(list, total - 1, total - 2); await until("fokus keyboard tetap di lagu yang dipindah", () => same(list));

  await ani.waitForTimeout(300); // daftar masih bisa digambar ulang oleh balasan server untuk tombol panah tadi
  await grips(ani).nth(0).evaluate((n) => n.scrollIntoView({ block: "center" })); a = await at(ani, 1); z = await at(ani, 2);
  await ani.mouse.move(a.x, a.y); await ani.mouse.down(); await ani.mouse.move(z.x, z.y + 8, { steps: 4 });
  await budi.locator("#queue li").last().locator(".icon").last().click(); await until("orang lain menghapus lagu di tengah geseran", async () => (await budi.locator("#queue li").count()) === total - 1);
  await ani.mouse.up(); list = shifted(list.split(",").slice(0, -1).join(), 1, 2); await until("geseran tetap benar walau antrean berubah", () => same(list));
  await ani.evaluate("getSelection().selectAllChildren(document.getElementById('list'))"); a = await at(ani, 1); await ani.mouse.move(a.x, a.y); await ani.mouse.down(); await ani.mouse.move(a.x, a.y + 62, { steps: 8 }); await ani.mouse.up(); list = shifted(list, 1, 2);
  await until("geseran berhasil walau ada teks terseleksi", () => same(list));
  a = await at(ani, 1); await ani.mouse.move(a.x, a.y); await ani.mouse.down(); await ani.mouse.move(a.x, a.y + 90, { steps: 4 }); await ani.keyboard.press("Escape"); await ani.mouse.up();
  await until("Escape membatalkan geseran", () => same(list));

  // Tinggi antrean dan gulirannya
  const box = (p, s) => p.evaluate(`(()=>{const r=document.querySelector('${s}').getBoundingClientRect();return{t:r.top,b:r.bottom}})()`);
  await until("antrean setinggi bagian video", async () => { const s = await box(ani, "#stage"), l = await box(ani, "#list"); return Math.abs(s.t - l.t) < 1 && Math.abs(s.b - l.b) < 1; });
  await until("daftar lagu bisa digulir", () => ani.evaluate("(()=>{const q=document.getElementById('queue');return q.scrollHeight>q.clientHeight+20&&q.clientHeight>120})()"));
  await ani.evaluate("scrollTo(0,0);document.getElementById('queue').scrollTop=0"); list = await order(ani); const len = list.split(",").length;
  await ani.screenshot({ path: SHOTS + "antrean.png" });
  a = await at(ani, 1); const edgeY = (await box(ani, "#queue")).b - 6;
  await ani.mouse.move(a.x, a.y); await ani.mouse.down(); await ani.mouse.move(a.x, edgeY, { steps: 5 });
  await until("daftar bergulir sendiri saat lagu dibawa ke tepi", () => ani.evaluate("(()=>{const q=document.getElementById('queue');return q.scrollTop>=q.scrollHeight-q.clientHeight-1})()"));
  await ani.mouse.move(a.x, edgeY + 30, { steps: 2 }); await ani.mouse.up(); list = shifted(list, 1, len - 1); await until("lagu sampai di urutan terakhir", () => same(list));
  await ani.evaluate("document.getElementById('queue').scrollTop=0"); await budi.locator("#queue .pick").last().click();
  await until("lagu yang diputar digulir agar terlihat", async () => { const s = await box(ani, "#queue"), l = await box(ani, "#queue .now"); return l.t >= s.t - 1 && l.b <= s.b + 1; });
  await budi.locator("#list").evaluate((n) => n.scrollIntoView()); await budi.screenshot({ path: SHOTS + "antrean-hp.png" });

  // Mode acak
  await ani.evaluate("scrollTo(0,0)"); const plain = await order(ani), first = plain.split(",")[0]; await ani.locator("#queue .pick").first().click();
  await budi.click("#shuffle"); await until("mode acak mengubah urutan putar di semua layar", async () => { const o = await order(ani); return o !== plain && o === (await order(budi)) && o.split(",").sort().join() === plain.split(",").sort().join(); });
  const mixed = (await order(ani)).split(",");
  await until("lagu yang diputar tetap, dan tombol Acak menyala", async () => mixed[0] === first && (await ani.getAttribute("#shuffle", "aria-pressed")) === "true" && (await ani.yt("y.s===1")));
  await ani.click("#next"); await until("lagu berikutnya mengikuti urutan acak", async () => (await budi.evaluate("document.querySelector('#queue .now').dataset.uid")) === mixed[1]);
  await budi.add("https://youtu.be/aaaaaaaaab1"); await until("lagu baru masuk setelah lagu yang diputar", async () => { const o = (await order(ani)).split(","); return o.length === mixed.length + 1 && o.slice(0, 2).join() === mixed.slice(0, 2).join(); });
  const extra = (await order(ani)).split(",").find((x) => !mixed.includes(x));
  await budi.click("#shuffle"); await until("urutan asli kembali saat acak dimatikan", () => same(plain + "," + extra));
  await budi.click("#shuffle"); await budi.click("#repeat"); await until("acak dan ulangi menyala", async () => (await ani.getAttribute("#repeat", "aria-pressed")) === "true" && (await ani.getAttribute("#shuffle", "aria-pressed")) === "true");
  await ani.locator("#queue .pick").last().click(); const round = await order(ani), lastUid = round.split(",").at(-1); await until("lagu terakhir aktif", async () => (await ani.evaluate("document.querySelector('#queue .now').dataset.uid")) === lastUid);
  await ani.click("#next"); await until("putaran berikutnya diacak lagi", async () => { const o = await order(ani); return o !== round && o.split(",")[0] !== lastUid && (await ani.evaluate("document.querySelector('#queue .now').dataset.uid")) === o.split(",")[0]; });
  await budi.click("#repeat"); await budi.click("#shuffle"); await until("acak mati lagi", () => same(plain + "," + extra));
  await ani.locator("#queue .pick").first().click(); await until("kembali ke lagu pertama", () => ani.yt("y.s===1"));

  // Daftar ruang
  const eka = await person("Eka", "/", { viewport: { width: 390, height: 844 } });
  const row = eka.locator("#rooms .dev", { hasText: "Musik <b>Kantor</b>" });
  await until("ruang aktif tampil dengan isinya", async () => /2 orang, memutar /.test(await row.textContent()));
  await eka.screenshot({ path: SHOTS + "daftar-ruang.png", fullPage: true });
  await budi.uncheck("#listed"); await until("ruang bisa disembunyikan dari daftar", async () => (await row.count()) === 0, 90);
  await budi.check("#listed"); await until("dan ditampilkan lagi", async () => (await row.count()) === 1, 90);
  await eka.fill("#myName", "Eka"); await row.click(); await until("sekali klik langsung masuk ruang", async () => new URL(eka.url()).pathname === path && (await eka.textContent("#roomTitle")).includes("Kantor") && (await order(eka)) === (await order(ani)));
  await ani.screenshot({ path: SHOTS + "ruang.png" });
  await eka.goBack(); await until("tombol kembali membuka daftar ruang", async () => (await row.count()) === 1);
  await eka.uncheck("#roomListed"); await eka.fill("#roomName", "Rahasia"); await eka.click("#create"); await until("ruang tersembunyi dibuat", async () => (await eka.textContent("#roomTitle")) === "Rahasia" && !(await eka.isChecked("#listed")));
  const rooms = async () => (await (await fetch(BASE + "/api/rooms")).json()).rooms.map((r) => r.name);
  await until("ruang tersembunyi tidak ada di daftar", async () => { const r = await rooms(); return r.length > 0 && !r.includes("Rahasia"); });
  await eka.check("#listed"); await until("muncul setelah ditampilkan", async () => (await rooms()).includes("Rahasia"));
  await eka.context().close(); await until("ruang yang ditinggalkan hilang dari daftar", async () => !(await rooms()).includes("Rahasia"));

  // Suara di beberapa perangkat
  const vol = (v) => budi.evaluate(`(()=>{const s=document.getElementById('volume');s.value=${v};s.oninput()})()`);
  if (!(await budi.isVisible("#devices"))) await budi.click("#pick");
  const tick = (p, who) => p.locator("#devList .dev", { hasText: who }).locator("input");
  await tick(budi, "Budi").check(); await until("dua perangkat bersuara bersamaan", async () => (await ani.yt("y.s===1&&!y.m")) && (await budi.yt("y.s===1&&!y.m")));
  await until("semua layar tahu perangkat mana yang bersuara", async () => (await ani.textContent("#where")).includes("perangkat ini dan Budi") && (await ani.locator("#devList input:checked").count()) === 2);
  await budi.locator("#devices").scrollIntoViewIfNeeded(); await budi.screenshot({ path: SHOTS + "centang-hp.png" });
  const gap = async () => { const [x, y] = await Promise.all([ani, budi].map((p) => p.evaluate("[fakePlayer.p+(Date.now()-fakePlayer.at)/1000*fakePlayer.r,Date.now()]"))); return Math.abs(x[0] - y[0] - (x[1] - y[1]) / 1000); };
  await budi.yt("y.p-=.25,1"); await until("selisih kecil dikejar dengan tempo, tanpa lompatan", () => budi.yt("y.r>1"), 30);
  await until("kedua suara seiring lagi", async () => (await gap()) < 0.12 && (await budi.yt("y.r===1")), 120);
  await budi.click("#sooner"); await until("jeda speaker bisa disetel per perangkat", async () => (await budi.textContent("#trimNow")) === "maju 50 milidetik"); await budi.click("#delay");
  await vol(60); await until("volume berlaku di semua perangkat yang bersuara", async () => (await ani.yt("y.v===60")) && (await budi.yt("y.v===60")));
  await ani.evaluate("fakePlayer.old=1"); await budi.evaluate("fakePlayer.old=1"); await tick(budi, "Ani").uncheck();
  await until("perangkat utama dilepas, yang lain lanjut tanpa jeda", async () => (await budi.yt("y.s===1&&!y.m&&y.old")) && (await ani.yt("y.m")) && (await budi.textContent("#where")).startsWith("Musik terdengar di perangkat ini."));
  await tick(budi, "Ani").check(); await until("dua lagi", () => ani.yt("y.s===1&&!y.m"));
  await budi.reload(); await until("perangkat utama pergi, musik lanjut di perangkat lain", async () => (await ani.yt("y.s===1&&!y.m")) && (await ani.textContent("#where")).startsWith("Musik terdengar di perangkat ini."));
  await budi.enter(); await until("perangkat yang dicentang bersuara lagi saat kembali", async () => (await budi.yt("y.s===1&&!y.m")) && (await ani.yt("y.s===1&&!y.m")));
  await budi.click("#pick"); await budi.locator("#devList .dev", { hasText: "Ani" }).locator("button").click(); await until("Hanya ini menyisakan satu perangkat", async () => (await ani.yt("y.s===1&&!y.m")) && (await budi.yt("y.m")) && (await budi.locator("#devList input:checked").count()) === 1);

  // Karaoke
  await ani.locator("#queue .pick", { hasText: "Senja" }).click(); await until("lagu asli", () => ani.yt("y.vid==='aaaaaaaaaa1'")); const hits = karHits;
  await budi.click("#karaoke"); await until("mode karaoke memutar versi karaoke yang paling cocok di semua layar", async () => (await ani.yt("y.vid==='karaoke0004'&&y.s===1&&!y.m")) && (await budi.yt("y.vid==='karaoke0004'&&y.m")));
  await until("versinya ditampilkan", async () => (await budi.textContent("#karText")).includes("(Karaoke Version)") && (await ani.getAttribute("#karaoke", "aria-pressed")) === "true");
  await budi.locator("#karBar").scrollIntoViewIfNeeded(); await budi.screenshot({ path: SHOTS + "karaoke-hp.png" }); await ani.evaluate("scrollTo(0,0)"); await ani.screenshot({ path: SHOTS + "karaoke.png" });
  await budi.click("#version"); await until("versi lain bisa dipilih", () => ani.yt("y.vid==='karaoke0003'&&y.s===1"));
  await ani.yt("y.o.events.onError({data:150}),1"); await until("versi yang rusak kembali ke lagu asli", async () => (await ani.yt("y.vid==='aaaaaaaaaa1'&&y.s===1")) && (await budi.textContent("#karText")).includes("tidak ditemukan"));
  await ani.locator("#queue .pick", { hasText: "Jalan Pulang" }).click(); await until("tanpa versi karaoke, lagu asli diputar dan dijelaskan", async () => (await ani.yt("y.vid==='aaaaaaaaaa2'&&y.s===1")) && (await budi.textContent("#karText")).includes("tidak ditemukan"));
  await until("pencarian karaoke dihemat", () => karHits - hits <= 4);
  await ani.locator("#queue .pick", { hasText: "Kopi Pagi" }).click(); const kar = (f) => ani.evaluate(`(()=>{const a=document.querySelector("#screen audio");return a&&(${f})})()`);
  await until("Audius meredam penyanyi dan tetap berbunyi", async () => (await kar("a.crossOrigin==='anonymous'&&!a.paused&&a.currentTime>0.3")) && (await ani.textContent("#karText")).includes("diredam") && !(await ani.isVisible("#silent")));
  await budi.click("#karaoke"); await until("karaoke mati: audio biasa, posisi lanjut", async () => (await kar("!a.crossOrigin&&!a.paused&&a.currentTime>0.3")) && !(await ani.isVisible("#karBar")));
  await ani.locator("#queue .pick").first().click(); await until("kembali ke YouTube setelah karaoke", () => ani.yt("y.s===1&&!y.m"));

  // Mikrofon
  await ani.evaluate("(()=>{const o=AudioContext.prototype.createMediaStreamSource;AudioContext.prototype.createMediaStreamSource=function(s){const n=o.call(this,s);window.heard=()=>{const a=this.createAnalyser();n.connect(a);return new Promise(r=>{let m=0,i=0;const t=setInterval(()=>{const b=new Float32Array(2048);a.getFloatTimeDomainData(b);for(const x of b)m=Math.max(m,Math.abs(x));if(++i>25){clearInterval(t);r(m)}},50)})};return n}})()");
  await ani.evaluate("(()=>{const P=AudioContext.prototype,N=window.made={};for(const k of ['createBiquadFilter','createDelay','createGain']){const o=P[k];P[k]=function(...a){const n=o.apply(this,a);(N[k]||=[]).push(n);return n}}window.fxNodes=()=>({bass:N.createBiquadFilter.at(-2).gain.value,treble:N.createBiquadFilter.at(-1).gain.value,time:N.createDelay.at(-1).delayTime.value,wet:N.createGain.at(-1).gain.value})})()");
  const fay = await person("Fay", path); await fay.enter();
  await budi.click("#mic"); await until("perangkat musik menjadi tujuan awal mikrofon", async () => (await budi.locator("#micList input").count()) === 2 && (await budi.locator("#micList li.on").textContent()).includes("Ani"));
  await budi.click("#micGo"); await until("mikrofon tersambung ke perangkat tujuan", async () => (await budi.locator("#micList li.on").textContent()).includes("tersambung"), 120);
  await until("suara mikrofon benar-benar sampai", async () => (await ani.evaluate("heard()")) > 0.02);
  await until("semua orang tahu mikrofon siapa yang aktif", async () => (await ani.textContent("#micNoteText")) === "Mikrofon Budi terdengar di perangkat ini." && (await fay.textContent("#micNoteText")).includes("terdengar di Ani") && !(await fay.isVisible("#micOff")));
  await budi.locator("#micPanel").scrollIntoViewIfNeeded(); await budi.screenshot({ path: SHOTS + "mik-hp.png" });
  await until("musik tidak terganggu", () => ani.yt("y.s===1&&!y.m"));
  const setFx = (k, v) => budi.evaluate(([k, v]) => { const s = document.getElementById("fx" + k); s.value = v; s.oninput(); }, [k, v]);
  const fxOf = () => ani.evaluate("JSON.stringify(window.fxNodes?.())");
  await setFx("Bass", 9); await setFx("Treble", -6); await setFx("Echo", 60); await setFx("Time", 400);
  await until("bass, treble, dan delay sampai di perangkat keluaran", async () => { const f = JSON.parse(await fxOf()); return Math.abs(f.bass - 9) < 0.2 && Math.abs(f.treble + 6) < 0.2 && Math.abs(f.time - 0.4) < 0.01 && Math.abs(f.wet - 0.42) < 0.02; });
  await until("nilainya ditampilkan", async () => (await budi.textContent("#fxBassNow")) === "+9 dB" && (await budi.textContent("#fxEchoNow")) === "60%");
  await budi.evaluate("window.gum=[];const g=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=(c)=>{gum.push(c.audio.noiseSuppression);return g(c)}");
  await budi.check("#fxNoise"); await until("noise cancelling membuka mikrofon lagi tanpa memutus sambungan", async () => (await budi.evaluate("gum.join()")) === "true" && (await budi.locator("#micList li.on").textContent()).includes("tersambung") && (await ani.evaluate("heard()")) > 0.02, 100);
  await budi.locator("#micFx").scrollIntoViewIfNeeded(); await budi.screenshot({ path: SHOTS + "efek-hp.png" });
  // NaN dari satu sampel rusak menetap di putaran gema; rangkaiannya harus pulih sendiri dengan setelan yang sama.
  const broke = await ani.evaluate("(()=>{const d=made.createDelay.at(-1),c=d.context,b=c.createBuffer(1,128,c.sampleRate);b.getChannelData(0).fill(NaN);const s=c.createBufferSource();s.buffer=b;s.connect(d);s.start();return made.createDelay.length})()");
  await until("suara mikrofon pulih dari nilai rusak", async () => (await ani.evaluate("made.createDelay.length")) > broke && Math.abs(JSON.parse(await fxOf()).bass - 9) < 0.2 && (await ani.evaluate("heard()")) > 0.02);
  await budi.click("#fxReset"); await until("pengatur suara kembali ke awal", async () => { const f = JSON.parse(await fxOf()); return Math.abs(f.bass) < 0.2 && f.wet < 0.01 && (await budi.evaluate("gum.join()")) === "true,false" && !(await budi.isChecked("#fxNoise")); });
  await budi.locator("#micList li", { hasText: "Fay" }).locator("input").check(); await until("mikrofon keluar di dua perangkat, termasuk yang bukan perangkat musik", async () => (await budi.locator("#micList li.on", { hasText: ", tersambung" }).count()) === 2 && (await fay.yt("y.m")), 120);
  await fay.reload(); await fay.enter(); await until("tersambung lagi setelah tujuannya dimuat ulang", async () => (await fay.textContent("#micNoteText")).includes("perangkat ini") && (await budi.locator("#micList li.on", { hasText: ", tersambung" }).count()) === 2, 120);
  await ani.click("#micOff"); await until("tujuan bisa menolak suara mikrofon", async () => (await budi.locator("#micList li.on").count()) === 1 && (await budi.locator("#micList li.on").textContent()).includes("Fay") && !(await ani.isVisible("#micOff")));
  await budi.click("#micGo"); await until("mikrofon dimatikan", async () => !(await ani.isVisible("#micNote")) && (await budi.getAttribute("#mic", "aria-pressed")) === "false");
  await fay.context().close();
  await budi.evaluate("Object.defineProperty(navigator,'mediaDevices',{value:undefined,configurable:true})"); await budi.click("#micGo"); await until("alamat tanpa https dijelaskan", async () => (await budi.textContent("#micMsg")).includes("https")); await budi.click("#mic");

  // Suara tidak keluar
  await ani.yt("y.mute(),1");
  await until("bisu di perangkat utama diberitahukan ke semua", async () => (await ani.textContent("#silentText")).includes("perangkat ini dibisukan") && (await budi.textContent("#silentText")).includes("perangkat Ani dibisukan"));
  await budi.locator("#silent").scrollIntoViewIfNeeded(); await budi.screenshot({ path: SHOTS + "bisu-hp.png" });
  await budi.click("#sound"); await until("suara dinyalakan dari remote", async () => (await ani.yt("!y.m")) && !(await budi.isVisible("#silent")) && !(await ani.isVisible("#silent")));
  await until("video remote tetap bisu", () => budi.yt("y.m"));
  await ani.evaluate("blockPlay=true"); await ani.yt("y.s=-1,1");
  await until("lagu yang tidak mau mulai diberitahukan", async () => (await budi.textContent("#silentText")).includes("belum berbunyi di perangkat Ani") && (await ani.isVisible("#sound")), 90);
  await ani.evaluate("blockPlay=false"); await ani.click("#sound"); await until("tombol memulai lagunya lagi", async () => (await ani.yt("y.s===1&&!y.m")) && !(await budi.isVisible("#silent")));
  await ani.evaluate("blockPlay=true;fakePlayer.old=1"); await ani.yt("y.s=-1,1"); await until("macet lagi", () => ani.isVisible("#sound"), 90); await ani.click("#sound");
  await until("pemutar yang tetap macet dibuat ulang", () => ani.yt("!y.old")); await ani.evaluate("blockPlay=false"); await until("lalu berbunyi dengan suara", () => ani.yt("y.s===1&&!y.m"));
  await ani.evaluate("blockPlay=true;fakePlayer.old=2"); await ani.yt("y.s=-1,1"); await until("pemutar macet dibuat ulang sendiri tanpa tombol", () => ani.yt("!y.old"), 140);
  await ani.evaluate("blockPlay=false"); await until("lalu mulai sendiri", async () => (await ani.yt("y.s===1&&!y.m")) && !(await ani.isVisible("#silent")));
  // Perilaku Chrome asli: video tidak mulai di tab yang tersembunyi.
  await ani.evaluate("blockPlay=true;Object.defineProperty(document,'hidden',{value:true,configurable:true})"); await ani.yt("y.s=-1,1");
  await until("tab yang tersembunyi dijelaskan ke remote", async () => (await budi.textContent("#silentText")).includes("Buka tab"));
  await ani.evaluate("blockPlay=false;delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))"); await until("mulai begitu tabnya dibuka", async () => (await ani.yt("y.s===1")) && !(await budi.isVisible("#silent")));
  // Tombol bisu di pemutar YouTube tersimpan di browser dan terbawa ke pemutar berikutnya.
  await ani.evaluate("localStorage.ytm='1'"); await ani.reload(); await ani.enter(); await until("bisu yang tersimpan tidak terbawa setelah dimuat ulang", () => ani.yt("y.s===1&&!y.m"));
  const twin = await ani.context().newPage(); await twin.goto(BASE + path); await twin.fill("#name", "Ani"); await twin.click("#joinForm button");
  await until("tab kedua mengambil suara", () => ani.yt("y.m")); await twin.close(); await until("tab pertama melanjutkan saat tab kedua ditutup", () => ani.yt("y.s===1&&!y.m"));
  await vol(0); await until("volume 0 dijelaskan", async () => (await ani.textContent("#silentText")).includes("Volume sedang 0") && !(await ani.isVisible("#sound"))); await vol(50); await until("volume kembali", async () => !(await ani.isVisible("#silent")));

  await until("pulih sendiri setelah skrip YouTube macet", async () => asked === 2 && (await dodi.yt("y.s===1&&!y.m")) && !(await dodi.isVisible("#silent")) && !(await dodi.isVisible("#hint")), 150);
  await dodi.context().close();

  // Tamu iseng langsung lewat WebSocket
  const raw = new WebSocket(`ws://localhost:${PORT}/ws/${path.split("/")[2]}`); const got = [];
  raw.onmessage = (e) => got.push(e.data); await new Promise((r) => raw.onopen = r);
  raw.send(JSON.stringify({ t: "hello", id: "iseng", name: "Iseng" }));
  const aniId = await ani.evaluate("localStorage.getItem('pb-id')");
  await until("id rahasia tidak bocor", () => got.length > 1 && !got.join().includes(aniId));
  raw.send(JSON.stringify({ t: "use", pid: "tidakada" })); raw.send(JSON.stringify({ t: "use" })); raw.send("bukan json"); raw.send(JSON.stringify({ t: "seek", pos: "x" }));
  await until("perangkat yang tidak ada ditolak", async () => got.join().includes("tidak terhubung") && (await ani.yt("!y.m")));
  raw.close();
  const w = await budi.evaluate("document.documentElement.scrollWidth"); await until("tidak melebar di ponsel", () => w <= 390);
  await until("tanpa error JavaScript", () => !errors.length);
} catch (e) { bad++; console.log("BERHENTI:", e.message); }
finally {
  if (errors.length) console.log(errors);
  if (bad) console.log(log.split("\n").filter((x) => /error|warn/i.test(x)).slice(-10).join("\n"));
  await browser?.close(); fake.close(); try { process.kill(-dev.pid); } catch {}
}
console.log(`${n - bad}/${n} lolos`);
process.exit(bad ? 1 : 0);

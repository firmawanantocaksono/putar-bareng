import assert from "node:assert/strict";
import { pick } from "../src/karaoke.js";
import { guess, parseLrc, score, translate } from "../src/lyrics.js";

assert.deepEqual(guess("Kanal Contoh - Senja di Kota Tua (Official Music Video)", "KanalVEVO"), { artist: "Kanal Contoh", track: "Senja di Kota Tua", who: "Kanal" });
assert.equal(guess("Senja di Kota Tua", "Kanal Contoh - Topic").artist, "Kanal Contoh");
assert.equal(guess("A - B (feat. C) [Lyrics] | Album D", "x").track, "B");
assert.deepEqual(parseLrc("[ar:x]\n[00:10.50]dua\n[00:01.00][01:02.3]satu"), [{ t: 1, x: "satu" }, { t: 10.5, x: "dua" }, { t: 62.3, x: "satu" }]);

const video = { title: "Kanal Contoh - Senja di Kota Tua", channel: "Kanal", dur: 100 }, g = guess(video.title, video.channel);
const rec = (o) => ({ trackName: "Senja di Kota Tua", artistName: "Kanal Contoh", duration: 100, syncedLyrics: "x", ...o });
assert(score(rec(), video, g) > score(rec({ duration: 140 }), video, g), "durasi terdekat menang");
assert(score(rec({ duration: 104 }), video, g) > score(rec({ syncedLyrics: null, plainLyrics: "x" }), video, g), "yang punya waktu menang");
assert(score(rec({ duration: 3 }), video, g) < 0, "entri rusak dibuang");
assert(score(rec({ trackName: "Lagu Lain" }), video, g) < 0, "lagu lain dibuang");

let sent = 0;
const AI = { run: async (_, a) => { sent++; return { choices: [{ message: { content: a.messages[1].content.replace(/\|(.*)/g, "|T:$1") } }] }; } };
assert.deepEqual(await translate({ AI }, ["reff", "", "bait", "reff"], "en"), ["T:reff", "", "T:bait", "T:reff"]);
assert.equal(sent, 1);
const real = fetch; globalThis.fetch = async (u) => Response.json({ responseStatus: 200, responseData: { translatedText: new URL(u).searchParams.get("q").replace(/^/gm, "M:") } });
assert.deepEqual(await translate({ AI: { run: async () => { throw new Error("jatah habis"); } } }, ["satu", "dua"], "en"), ["M:satu", "M:dua"], "cadangan dipakai");
globalThis.fetch = real;
const kar = (t) => ({ videoId: t, title: t });
assert.deepEqual(pick([kar("Dan (live)"), kar("Karaoke Lagu Lain"), kar("DAN karaoke female key"), kar("Dan - Sheila On 7 (KARAOKE)")], { artist: "Sheila on 7", track: "Dan" }).map((x) => x.title), ["Dan - Sheila On 7 (KARAOKE)", "DAN karaoke female key"], "karaoke yang cocok");
console.log("ok   uji lirik dan terjemahan");

// Sumber musik selain YouTube: Audius (terbuka, tanpa API key) dan SoundCloud (lewat widget resminya).
// Lagu dari sini punya videoId berawalan "au:" atau "sc:"; tanpa awalan berarti YouTube.
import { parseLink, lookupVideo, playlist } from "./youtube.js";

const APP = "app_name=PutarBareng";
const https = (u) => (typeof u === "string" && /^https:\/\//.test(u) ? u.slice(0, 500) : "");
const toUrl = (t) => { try { return new URL(/^https?:\/\//i.test(t) ? t : "https://" + t); } catch { return null; } };

async function audius(env, path) {
  const res = await fetch(`${env.AUDIUS_URL || "https://api.audius.co/v1"}${path}${path.includes("?") ? "&" : "?"}${APP}`, { signal: AbortSignal.timeout(8000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Audius sedang bermasalah. Coba lagi nanti.");
  return (await res.json()).data;
}
const playable = (t) => t && /^[\w-]{3,20}$/.test(t.id) && t.is_streamable !== false && !t.is_stream_gated && t.access?.stream !== false;
const fromAudius = (t) => ({
  videoId: "au:" + t.id, title: String(t.title || "Lagu Audius").slice(0, 200), channel: String(t.user?.name || "").slice(0, 100),
  art: https(t.artwork?.["480x480"] || t.artwork?.["150x150"]),
});

export async function searchAudius(env, q) {
  const d = await audius(env, `/tracks/search?query=${encodeURIComponent(q)}`);
  return (Array.isArray(d) ? d : []).filter(playable).slice(0, 12).map(fromAudius);
}

async function lookupAudius(env, path) {
  const d = await audius(env, path);
  const t = Array.isArray(d) ? d[0] : d;
  if (!t) return { error: "Lagu Audius itu tidak ditemukan." };
  if (!t.title || t.playlist_name) return { error: "Tempel link satu lagu Audius, bukan profil atau playlist." };
  if (!playable(t)) return { error: "Lagu Audius ini terkunci oleh pemiliknya, jadi tidak bisa diputar." };
  return fromAudius(t);
}

async function lookupSoundCloud(env, link) {
  const res = await fetch(`${env.SOUNDCLOUD_URL || "https://soundcloud.com/oembed"}?format=json&url=${encodeURIComponent(link)}`, { signal: AbortSignal.timeout(8000) });
  if (res.status === 403 || res.status === 401) return { error: "Pemilik lagu ini tidak mengizinkan pemutaran di luar SoundCloud." };
  if (res.status === 404 || res.status === 400) return { error: "Lagu SoundCloud itu tidak ditemukan." };
  if (!res.ok) throw new Error("SoundCloud sedang bermasalah. Coba lagi nanti.");
  const d = await res.json();
  const id = String(d.html || "").replace(/%25/g, "%").replace(/%2F/gi, "/").replace(/%3A/gi, ":").match(/\/tracks\/(?:soundcloud:tracks:)?(\d+)/)?.[1];
  if (!id) return { error: "Tempel link satu lagu SoundCloud, bukan profil atau playlist." };
  const channel = String(d.author_name || "").slice(0, 100);
  const title = String(d.title || "Lagu SoundCloud").slice(0, 200);
  return { videoId: "sc:" + id, title: channel && title.endsWith(` by ${channel}`) ? title.slice(0, -4 - channel.length) : title, channel, art: https(d.thumbnail_url) };
}

/** Ubah link apa pun menjadi daftar lagu. Mengembalikan { items } atau { error }. */
export async function resolve(env, text) {
  text = String(text || "").trim().slice(0, 1000);
  const one = (v) => (v.error ? v : { items: [v] });
  const au = text.match(/^au:([\w-]{3,20})$/);
  if (au) return one(await lookupAudius(env, "/tracks/" + au[1]));

  const yt = parseLink(text);
  if (yt?.videoId) return one(await lookupVideo(env, yt.videoId));
  if (yt?.playlistId) {
    if (!env.YOUTUBE_API_KEY) return { error: "Link playlist belum didukung. Tempel link videonya satu per satu." };
    const items = await playlist(env, yt.playlistId);
    return items.length ? { items } : { error: "Playlist itu kosong atau privat." };
  }

  const u = toUrl(text), host = u?.hostname.toLowerCase().replace(/^(www|m)\./, "");
  if (host === "audius.co") return one(await lookupAudius(env, "/resolve?url=" + encodeURIComponent("https://audius.co" + u.pathname)));
  if (host === "soundcloud.com" || host === "on.soundcloud.com") return one(await lookupSoundCloud(env, `https://${host}${u.pathname}`));
  if (host === "open.spotify.com" || host === "spotify.link") return { error: "Spotify tidak mengizinkan lagunya diputar di aplikasi seperti ini. Cari judulnya di YouTube, Audius, atau SoundCloud." };
  return { error: "Link itu tidak dikenali. Pakai link YouTube, SoundCloud, atau Audius." };
}

// Semua akses ke YouTube dari sisi server ada di sini.
export const NO_TITLE = "Video YouTube";
const ID = /^[\w-]{11}$/;

/** Ubah teks/link apa pun menjadi { videoId } atau { playlistId }, atau null. */
export function parseLink(text) {
  text = String(text || "").trim();
  if (ID.test(text) && /[\d_A-Z-]/.test(text)) return { videoId: text };
  let u;
  try { u = new URL(/^https?:\/\//i.test(text) ? text : "https://" + text); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  let v = null;
  if (host === "youtu.be") v = u.pathname.split("/")[1];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    v = u.searchParams.get("v") || u.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/]+)/)?.[1];
  } else return null;
  if (v && ID.test(v)) return { videoId: v };
  const list = u.searchParams.get("list");
  if (list && /^[\w-]{10,64}$/.test(list)) return { playlistId: list };
  return null;
}

/** Judul & nama channel lewat oEmbed (tanpa API key). */
export async function lookupVideo(env, videoId) {
  const base = env.OEMBED_URL || "https://www.youtube.com/oembed";
  const target = encodeURIComponent("https://www.youtube.com/watch?v=" + videoId);
  let res;
  try {
    res = await fetch(`${base}?format=json&url=${target}`, { signal: AbortSignal.timeout(6000) });
  } catch {
    return { videoId, title: NO_TITLE, channel: "" };
  }
  if (res.status === 401 || res.status === 403) return { error: "Pemilik video ini tidak mengizinkan pemutaran di luar YouTube." };
  if (res.status === 400 || res.status === 404) return { error: "Video tidak ditemukan. Periksa lagi link-nya." };
  if (!res.ok) return { videoId, title: NO_TITLE, channel: "" };
  const d = await res.json().catch(() => ({}));
  return { videoId, title: String(d.title || NO_TITLE).slice(0, 200), channel: String(d.author_name || "").slice(0, 100) };
}

const decode = (s) => String(s || "")
  .replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

async function api(env, path, params) {
  const base = env.YT_API_URL || "https://www.googleapis.com/youtube/v3";
  const res = await fetch(`${base}/${path}?${new URLSearchParams({ ...params, key: env.YOUTUBE_API_KEY })}`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    const quota = res.status === 403 || res.status === 429;
    throw new Error(quota ? "Pencarian YouTube ditolak, biasanya karena jatah hari ini habis. Pilih Audius, atau tempel link YouTube." : "Pencarian YouTube sedang bermasalah. Coba lagi nanti.");
  }
  return res.json();
}

export async function search(env, q) {
  const d = await api(env, "search", { part: "snippet", type: "video", videoEmbeddable: "true", maxResults: "12", q });
  return (d.items || []).filter((i) => ID.test(i.id?.videoId)).map((i) => ({
    videoId: i.id.videoId, title: decode(i.snippet.title), channel: decode(i.snippet.channelTitle),
  }));
}

export async function playlist(env, playlistId) {
  const d = await api(env, "playlistItems", { part: "snippet", maxResults: "50", playlistId });
  return (d.items || [])
    .filter((i) => ID.test(i.snippet?.resourceId?.videoId) && i.snippet.videoOwnerChannelTitle)
    .map((i) => ({ videoId: i.snippet.resourceId.videoId, title: i.snippet.title.slice(0, 200), channel: i.snippet.videoOwnerChannelTitle.slice(0, 100) }));
}

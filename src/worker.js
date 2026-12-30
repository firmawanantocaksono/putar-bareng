import { search } from "./youtube.js";
import { searchAudius } from "./sources.js";
export { Room } from "./room.js";
export { Lobby } from "./lobby.js";

const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers });

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);

    const ws = url.pathname.match(/^\/ws\/([a-z0-9]{6,24})$/);
    if (ws) {
      if (req.headers.get("Upgrade") !== "websocket") return json({ error: "Butuh WebSocket" }, 426);
      const origin = req.headers.get("Origin");
      if (origin && new URL(origin).host !== url.host) return json({ error: "Asal tidak dikenal" }, 403);
      return env.ROOMS.get(env.ROOMS.idFromName(ws[1])).fetch(req);
    }

    if (url.pathname === "/api/config") return json({ search: !!env.YOUTUBE_API_KEY, publicUrl: env.PUBLIC_URL || null });

    if (url.pathname === "/api/rooms") return json({ rooms: await env.LOBBY.get(env.LOBBY.idFromName("lobby")).list() }, 200, { "Cache-Control": "no-store" });

    if (url.pathname === "/api/search") {
      const audius = url.searchParams.get("src") === "au";
      if (!audius && !env.YOUTUBE_API_KEY) return json({ error: "Pencarian YouTube belum diaktifkan di situs ini. Pilih Audius, atau tempel link YouTube." }, 503);
      const site = req.headers.get("Sec-Fetch-Site");
      if (site && site !== "same-origin") return json({ error: "Asal tidak dikenal" }, 403);
      const q = (url.searchParams.get("q") || "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 100);
      if (q.length < 2) return json({ items: [] });
      // Jatah pencarian gratis hanya 100 per hari, jadi hasilnya disimpan sehari.
      const key = new Request(`${url.origin}/api/search?src=${audius ? "au" : "yt"}&q=${encodeURIComponent(q)}`);
      const hit = await caches.default.match(key);
      if (hit) return hit;
      try {
        const res = json({ items: await (audius ? searchAudius : search)(env, q) }, 200, { "Cache-Control": "public, max-age=86400" });
        ctx.waitUntil(caches.default.put(key, res.clone()));
        return res;
      } catch (e) {
        return json({ error: e.message }, 502);
      }
    }
    return json({ error: "Tidak ditemukan" }, 404);
  },
};

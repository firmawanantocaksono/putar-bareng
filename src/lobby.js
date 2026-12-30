import { DurableObject } from "cloudflare:workers";

const FRESH = 60e3; // laporan yang lebih lama dari ini ditanyakan ulang ke ruangnya

/** Daftar ruang yang sedang dipakai. Setiap ruang melapor sendiri saat isinya berubah. */
export class Lobby extends DurableObject {
  async report(code, info) {
    if (info) await this.ctx.storage.put("r:" + code, { ...info, at: Date.now() });
    else await this.ctx.storage.delete("r:" + code);
  }

  async list() {
    const all = [...(await this.ctx.storage.list({ prefix: "r:", limit: 500 }))].map(([k, v]) => [k.slice(2), v]);
    // Ruang yang mati tanpa sempat melapor tidak boleh terus tampil.
    const old = all.filter(([, v]) => Date.now() - v.at > FRESH).slice(0, 40);
    await Promise.all(old.map(async (e) => {
      try { e[1] = await this.env.ROOMS.get(this.env.ROOMS.idFromName(e[0])).summary(); } catch { return; }
      await this.report(e[0], e[1]);
    }));
    return all.filter(([, v]) => v).map(([code, { at, ...v }]) => ({ code, ...v })).sort((a, b) => b.people - a.people || a.name.localeCompare(b.name)).slice(0, 100);
  }
}

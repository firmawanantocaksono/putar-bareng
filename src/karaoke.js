import { search } from "./youtube.js";
import { guess } from "./lyrics.js";

const KARAOKE = /karaoke|minus ?one|instrumental|tanpa vo[ck]al|no vocals?|backing track/i;
export const isKaraoke = (title) => KARAOKE.test(title);
const words = (s) => String(s).toLowerCase().normalize("NFKD").match(/[\p{L}\p{N}]+/gu) || [];

/** Versi karaoke dari hasil pencarian: harus menyebut karaoke dan judul lagunya, yang cocok penyanyinya didahulukan. */
export function pick(items, { artist, track }) {
  const need = new Set(words(track)), by = words(artist);
  const rate = (x) => {
    const have = new Set(words(x.title));
    if (!isKaraoke(x.title) || !need.size) return -1;
    const hit = [...need].filter((w) => have.has(w)).length / need.size;
    if (hit < 0.6) return -1;
    return hit + (by.length ? by.filter((w) => have.has(w)).length / by.length : 0) + (/karaoke/i.test(x.title) ? 0.3 : 0) - (/\b(female|male|wanita|pria|cewek|cowok)\b|key|nada|piano|acoustic|akustik|cover/i.test(x.title) ? 0.25 : 0);
  };
  return items.map((x) => [rate(x), x]).filter(([r]) => r >= 0).sort((a, b) => b[0] - a[0]).slice(0, 6).map(([, x]) => x);
}

/** YouTube tidak memberi akses ke suaranya, jadi suara penyanyi tidak bisa dihilangkan. Gantinya dicarikan versi karaokenya. */
export async function findKaraoke(env, song) {
  const g = guess(song.title, song.channel);
  return pick(await search(env, `${g.artist} ${g.track} karaoke`.trim().slice(0, 100)), g).filter((x) => x.videoId !== song.videoId);
}

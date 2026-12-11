// Penilaian aturan meja (langsung dalam Kecik, tanpa tai).
// score.fan = total Kecik yang diterima pemenang (dipakai juga untuk membandingkan nilai tangan);
// score.each = bayaran tiap lawan saat cu mo.
import { countsOfKinds, suitOf } from './tiles.js';
import { decompositions, isSevenPairs } from './hand.js';

export const MIN_FAN = 0; // tangan lengkap apa pun sah (minimal Chicken)
export const START_CHIPS = 300;

// Satu-satunya tempat tabel bayar: [dari buangan (pembuang bayar), cu mo (tiap lawan bayar)].
export const PAYOUT = {
  chicken: ['Chicken', 20, 10],
  tuiTuiHu: ['Tui tui hu (semua bong)', 50, 10],
  jaoIt: ['Jao it (satu jenis + kehormatan)', 50, 30],
  jiTue: ['Ji tue (kembar 7)', 70, 45],
  threeKong: ['Tiga kong', 70, 45],
  itSik: ['It sik (satu jenis murni)', 100, 60],
  bongBongJaoIt: ['Bong bong jao it (semua bong satu jenis)', 100, 60],
  jiTueJaoIt: ['Ji tue jao it (kembar 7 satu jenis)', 100, 60],
  sevenFlowers: ['Tujuh bunga', 0, 45],
};
// Bonus: tangan sisa 1 kartu (dari buangan / tiap orang), kong (pemberi / tertutup tiap orang / tambahan tiap orang), set bunga (tiap orang).
export const BONUS = { single: [15, 5], kongGiven: 6, kongConcealed: 4, kongAdded: 2, flowerSet: 4 };

// Hasil penilaian untuk satu pola tertentu (juga dipakai untuk menang langsung: tiga kong, tujuh bunga).
export function special(key, selfDrawn, extra = []) {
  const [name, ron, each] = PAYOUT[key];
  const items = [{ key, name, fan: selfDrawn ? 3 * each : ron }];
  let tot = items[0].fan, per = each;
  for (const [k, n, r, e] of extra) { items.push({ key: k, name: n, fan: selfDrawn ? 3 * e : r }); tot += items[items.length - 1].fan; per += e; }
  return { key, fan: tot, each: per, items };
}

// ctx: { kinds: jenis kartu tertutup termasuk kartu menang, melds: [{type, kind, concealed}], selfDrawn }
// Mengembalikan { key, fan, each, items } atau null kalau bukan tangan menang.
export function scoreHand(ctx) {
  const melds = ctx.melds || [];
  const c = countsOfKinds(ctx.kinds);
  const suits = new Set([...ctx.kinds, ...melds.map((m) => m.kind)].map(suitOf));
  const hasHonor = suits.delete(3);
  const oneSuit = suits.size === 1;
  const keys = [];
  if (!melds.length && isSevenPairs(c)) keys.push(oneSuit ? 'jiTueJaoIt' : 'jiTue');
  for (const d of decompositions(c, 4 - melds.length)) {
    const allPong = d.sets.every((s) => s.t === 'pong') && melds.every((m) => m.type !== 'chi');
    if (allPong) keys.push(oneSuit ? 'bongBongJaoIt' : 'tuiTuiHu');
    if (oneSuit) keys.push(hasHonor ? 'jaoIt' : 'itSik');
    keys.push('chicken');
  }
  if (!keys.length) return null;
  const best = keys.reduce((a, b) => (PAYOUT[b][1] > PAYOUT[a][1] ? b : a));
  // tangan tinggal 1 kartu (semua set terbuka/kong) lalu menang dengan pasangannya
  const extra = melds.length === 4 ? [['single', 'Bonus sisa 1 kartu', ...BONUS.single]] : [];
  return special(best, !!ctx.selfDrawn, extra);
}

// Dari buangan: hanya pembuang yang bayar. Cu mo: tiap lawan bayar score.each.
export function payments(winner, from, score) {
  const p = [0, 0, 0, 0];
  for (let s = 0; s < 4; s++) {
    if (s === winner) continue;
    const pay = from === null || from === undefined ? score.each : s === from ? score.fan : 0;
    if (!pay) continue;
    p[s] = -pay;
    p[winner] += pay;
  }
  return p;
}

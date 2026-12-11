import test from 'node:test';
import assert from 'node:assert/strict';
import { Round, newMatch, applyResult } from '../js/rules.js';
import { mulberry32, kindOf } from '../js/tiles.js';
import { kinds, idsFor } from './helpers.js';

function allTiles(r) {
  const t = [...r.wall];
  for (let s = 0; s < 4; s++) {
    t.push(...r.hands[s], ...r.flowers[s], ...r.discards[s]);
    for (const m of r.melds[s]) t.push(...m.tiles);
  }
  if (r.phase === 'robkong') t.push(r.claim.tile);
  return t;
}

// Agen acak: pilih aksi sah secara acak.
function randomAction(p, rng) {
  const o = p.options;
  if (p.type === 'turn') {
    if (o.tsumo && rng() < 0.5) return { type: 'tsumo' };
    if (o.kongs.length && rng() < 0.5) return { type: 'kong', kind: o.kongs[0].kind };
    return null; // buang acak (diisi pemanggil)
  }
  const ch = ['pass'];
  if (o.hu) ch.push('hu');
  if (o.pong) ch.push('pong');
  if (o.kong) ch.push('kong');
  if (o.chi) ch.push('chi');
  const t = ch[Math.floor(rng() * ch.length)];
  return t === 'chi' ? { type: 'chi', start: o.chi[0] } : { type: t };
}

test('jumlah kartu tetap 144 tanpa ganda/hilang selama 300 ronde acak', () => {
  const rng = mulberry32(7);
  let wins = 0;
  for (let g = 0; g < 300; g++) {
    const r = new Round({ dealer: g % 4, rng }).start();
    let steps = 0;
    while (r.phase !== 'end') {
      const t = allTiles(r);
      assert.equal(t.length, 144);
      assert.equal(new Set(t).size, 144);
      for (const p of r.pending()) {
        if (r.phase === 'end') break;
        let a = randomAction(p, rng);
        if (!a) { const h = r.hands[p.seat]; a = { type: 'discard', tile: h[Math.floor(rng() * h.length)] }; }
        r.act(p.seat, a);
      }
      assert.ok(++steps < 2000);
    }
    if (r.result.type === 'win') wins++;
    for (let s = 0; s < 4; s++) {
      const n = r.hands[s].length + r.melds[s].length * 3;
      assert.ok(n === 13 || n === 14, 'jumlah kartu tangan ' + n);
    }
  }
  assert.ok(wins > 0);
});

// Siapkan meja: pemain 0 akan membuang `discard`.
function setup(handsStr, discardKind) {
  const used = new Set();
  const r = new Round({ dealer: 0 });
  const dTile = idsFor([discardKind], used)[0];
  r.hands = handsStr.map((h) => idsFor(kinds(h), used));
  r.hands[0].push(dTile);
  r.wall = r.wall.filter((t) => !used.has(t) && kindOf(t) < 34);
  r.phase = 'turn'; r.turn = 0; r.flags = { selfDraw: false };
  return { r, dTile };
}

test('prioritas klaim: menang > pong > chi, dan menang terdekat', () => {
  const k5b = kinds('5b')[0];
  const { r, dTile } = setup([
    '111222333p 999m 1z',
    '34b 789p 123m 456m 77z', // chi 345b, juga bisa menang dengan 5b? tidak (34b+5b=345 ok -> menang!)
    '55b 1234567m 11z 2z 3z', // pong
    '5b 678p 678m 22z 333z 4z', // tidak
  ], k5b);
  r.act(0, { type: 'discard', tile: dTile });
  const pend = new Map(r.pending().map((p) => [p.seat, p.options]));
  assert.ok(pend.get(1).hu && pend.get(1).chi);
  assert.ok(pend.get(2).pong);
  r.act(2, { type: 'pong' });
  r.act(1, { type: 'hu' });
  assert.equal(r.result.type, 'win');
  assert.equal(r.result.winner, 1);
});

test('pong mengalahkan chi', () => {
  const k5b = kinds('5b')[0];
  const { r, dTile } = setup([
    '111222333p 999m 1z',
    '34b 789p 123m 456m 67z',
    '55b 1234567m 11z 2z 3z',
    '678p 678m 22z 333z 14z',
  ], k5b);
  r.act(0, { type: 'discard', tile: dTile });
  r.act(1, { type: 'chi', start: k5b - 2 });
  r.act(2, { type: 'pong' });
  assert.equal(r.turn, 2);
  assert.equal(r.melds[2][0].type, 'pong');
  assert.equal(r.melds[1].length, 0);
});

test('dua pemain bisa menang: yang terdekat urutan giliran menang', () => {
  const k5b = kinds('5b')[0];
  const { r, dTile } = setup([
    '111222333p 999m 1z',
    '6789p 123m 456m 666z',
    '34b 789p 123m 456m 77z',
    '34b 789p 456p 789m 22z',
  ], k5b);
  r.act(0, { type: 'discard', tile: dTile });
  r.act(3, { type: 'hu' });
  r.act(2, { type: 'hu' });
  assert.equal(r.result.winner, 2);
});

test('chi hanya dari pemain di kiri', () => {
  const k5b = kinds('5b')[0];
  const { r, dTile } = setup([
    '111222333p 999m 7z',
    '1234567m 11z 2z 3z 4z 5z',
    '34b 1234567m 11z 2z 3z',
    '678p 678m 22z 666z 47z',
  ], k5b);
  r.act(0, { type: 'discard', tile: dTile });
  assert.ok(!r.pending().some((p) => p.seat === 2));
});

test('rotasi bandar dan putaran angin', () => {
  const m = newMatch('east');
  applyResult(m, { type: 'draw', payments: [0, 0, 0, 0] });
  assert.equal(m.dealer, 0);
  applyResult(m, { type: 'win', winner: 0, payments: [0, 0, 0, 0] });
  assert.equal(m.dealer, 0);
  for (let i = 1; i <= 3; i++) { applyResult(m, { type: 'win', winner: (m.dealer + 1) % 4, payments: [0, 0, 0, 0] }); assert.equal(m.dealer, i); }
  assert.ok(!m.over);
  applyResult(m, { type: 'win', winner: 1, payments: [0, 0, 0, 0] });
  assert.ok(m.over);
});

test('menang boleh dari buangan pemain di kanan (bukan hanya kiri)', () => {
  // pemain 1 (kanan dari pemain 0) membuang 5 bambu; pemain 0 menunggu 5 bambu
  const used = new Set();
  const r = new Round({ dealer: 1 });
  const k5b = kinds('5b')[0];
  const d = idsFor([k5b], used)[0];
  r.hands = [
    idsFor(kinds('34b 789p 123m 456m 77z'), used),  // semua chi -> tai cukup
    idsFor(kinds('111222333p 999m 1z'), used),
    idsFor(kinds('678p 678m 22z 666z 47z'), used),
    idsFor(kinds('1234567m 11z 2z 3z 4z 5z'), used),
  ];
  r.hands[1].push(d);
  r.wall = r.wall.filter((t) => !used.has(t) && kindOf(t) < 34);
  r.phase = 'turn'; r.turn = 1; r.flags = { selfDraw: false };
  r.act(1, { type: 'discard', tile: d });
  const mine = r.pending().find((p) => p.seat === 0);
  assert.ok(mine && mine.options.hu, 'pemain 0 harus bisa Hu dari buangan pemain kanan');
  assert.ok(!mine.options.chi, 'chi dari pemain kanan tidak boleh');
  for (const p of r.pending()) r.act(p.seat, p.seat === 0 ? { type: 'hu' } : { type: 'pass' });
  assert.equal(r.result.winner, 0);
  assert.equal(r.result.from, 1);
});

test('tangan lengkap tanpa tai boleh Hu sebagai Chicken Hand', () => {
  const used = new Set();
  const r = new Round({ dealer: 1 });
  const k5b = kinds('5b')[0];
  const d = idsFor([k5b], used)[0];
  r.hands = [
    idsFor(kinds('34b 789p 123m 444m 88m'), used), // chi+pong campur, tanpa pola -> 0 tai
    idsFor(kinds('111222333p 999m 1z'), used),
    idsFor(kinds('678p 678m 22z 666z 47z'), used),
    idsFor(kinds('1235679m 11z 2z 3z 4z 5z'), used),
  ];
  r.hands[1].push(d);
  r.flowers[0] = [136]; // punya bunga bukan miliknya -> kehilangan fan "tanpa bunga"
  used.add(136);
  r.wall = r.wall.filter((t) => !used.has(t) && kindOf(t) < 34);
  r.phase = 'turn'; r.turn = 1; r.flags = { selfDraw: false };
  r.act(1, { type: 'discard', tile: d });
  const mine = r.pending().find((p) => p.seat === 0);
  assert.ok(mine && mine.options.hu, 'chicken hand harus bisa Hu');
  assert.equal(mine.options.hu.key, 'chicken');
  assert.equal(mine.options.hu.fan, 20);
});

test('bot beruntung mendapat kartu terbaik dari beberapa kartu teratas dinding', () => {
  const used = new Set();
  const r = new Round({ dealer: 0, rng: () => 0 });
  r.hands = [
    idsFor(kinds('111222333p 999m 1z'), used),
    idsFor(kinds('34b 789p 123m 456m 77z'), used), // menunggu 2b atau 5b
    idsFor(kinds('678p 678m 22z 666z 4z'), used),
    idsFor(kinds('1235679m 11z 2z 3z 4z'), used),
  ];
  const k5b = kinds('5b')[0];
  const good = idsFor([k5b], used)[0];
  const rest = r.wall.filter((t) => !used.has(t) && kindOf(t) < 34 && kindOf(t) !== k5b && kindOf(t) !== k5b - 3);
  r.wall = [...rest.slice(0, 5), good, ...rest.slice(5)];
  r.luck = { seats: [1], chance: 1, depth: 8 };
  r._draw(1, false);
  assert.equal(r.drawn, good);
  assert.ok(r.turnOptions().tsumo);
});

test('bonus kong dibayar langsung & kong ketiga langsung menang', () => {
  const used = new Set();
  const r = new Round({ dealer: 0 });
  r.hands = [
    idsFor(kinds('1111b 2222b 3333b 5p'), used), // 14 kartu: 3 kong tertutup + 2
    idsFor(kinds('111222333p 999m 1z'), used),
    idsFor(kinds('678p 678m 22z 666z 47z'), used),
    idsFor(kinds('1235679m 11z 2z 3z 4z'), used),
  ];
  r.hands[0].push(idsFor(kinds('6p'), used)[0]);
  r.wall = r.wall.filter((t) => !used.has(t) && kindOf(t) < 34);
  r.phase = 'turn'; r.turn = 0; r.flags = { selfDraw: true };
  r.act(0, { type: 'kong', kind: kinds('1b')[0] });
  assert.deepEqual(r.bonus, [12, -4, -4, -4]);
  r.phase = 'turn'; r.turn = 0; r.flags = { selfDraw: true }; r._opts = null;
  r.act(0, { type: 'kong', kind: kinds('2b')[0] });
  r.phase = 'turn'; r.turn = 0; r.flags = { selfDraw: true }; r._opts = null;
  r.act(0, { type: 'kong', kind: kinds('3b')[0] });
  assert.equal(r.phase, 'end');
  assert.equal(r.result.score.key, 'threeKong');
  // 3 bonus kong tertutup (12 x 3 = 36) + cu mo tiga kong (45 x 3 = 135)
  assert.deepEqual(r.result.payments, [171, -57, -57, -57]);
});

test('set bunga dapat bonus langsung, tujuh bunga langsung menang', () => {
  const r = new Round({ dealer: 0 });
  r.hands = [[], [], [], []];
  for (const f of [136, 137, 138]) r._flower(1, f);
  assert.deepEqual(r.bonus, [0, 0, 0, 0]);
  r._flower(1, 139); // set bunga 1-4 lengkap
  assert.deepEqual(r.bonus, [-4, 12, -4, -4]);
  for (const f of [140, 141]) r._flower(1, f);
  assert.equal(r.phase !== 'end', true);
  r._flower(1, 142); // bunga ke-7 (sekaligus set musim belum lengkap)
  assert.equal(r.phase, 'end');
  assert.equal(r.result.score.key, 'sevenFlowers');
  assert.deepEqual(r.result.payments, [-49, 147, -49, -49]);
});

test('2 pasang + 3 set: Hu dari buangan & cu mo terdeteksi (dengan/tanpa set terbuka)', () => {
  const mk = (hands, meldsOf1 = []) => {
    const used = new Set();
    const r = new Round({ dealer: 0 });
    r.hands = hands.map((h) => idsFor(kinds(h), used));
    r.melds[1] = meldsOf1.map((m) => ({ type: 'pong', kind: kinds(m)[0], tiles: idsFor(kinds(m + m[0] + m[0] + m.slice(-1)).slice(0, 3), used), concealed: false, from: 2 }));
    return { r, used };
  };
  // dari buangan: pemain 1 menunggu 1z atau 2z
  {
    const { r, used } = mk(['111222333p 99m 3z', '123b 456p 789m 11z 22z', '678p 678m 44z 666z 4z', '1235679m 33b 55b 7z']);
    const d = idsFor(kinds('1z'), used)[0];
    r.hands[0].push(d);
    r.wall = r.wall.filter((t) => !used.has(t) && kindOf(t) < 34);
    r.phase = 'turn'; r.turn = 0; r.flags = { selfDraw: false };
    r.act(0, { type: 'discard', tile: d });
    const p = r.pending().find((x) => x.seat === 1);
    assert.ok(p && p.options.hu, 'Hu dari buangan harus muncul');
  }
  // cu mo: pemain 1 mengambil 2z
  {
    const { r, used } = mk(['111222333p 99m 3z', '123b 456p 789m 11z 22z', '678p 678m 44z 666z 4z', '1235679m 33b 55b 7z']);
    const t = idsFor(kinds('2z'), used)[0];
    r.wall = [t, ...r.wall.filter((x) => !used.has(x) && kindOf(x) < 34)];
    r.flags = {};
    r._draw(1, false);
    assert.ok(r.turnOptions().tsumo, 'Cu mo harus muncul');
  }
  // dengan 2 set terbuka: tangan 456p 11z 22z + 1z dari buangan
  {
    const used = new Set();
    const r = new Round({ dealer: 0 });
    r.hands = ['111222333p 99m 3z', '456p 11z 22z', '678p 678m 44z 666z 4z', '1235679m 33b 55b 7z'].map((h) => idsFor(kinds(h), used));
    r.melds[1] = [kinds('7b')[0], kinds('8m')[0]].map((k) => ({ type: 'pong', kind: k, tiles: idsFor([k, k, k], used), concealed: false, from: 2 }));
    const d = idsFor(kinds('2z'), used)[0];
    r.hands[0].push(d);
    r.wall = r.wall.filter((x) => !used.has(x) && kindOf(x) < 34);
    r.phase = 'turn'; r.turn = 0; r.flags = { selfDraw: false };
    r.act(0, { type: 'discard', tile: d });
    assert.ok(r.pending().find((x) => x.seat === 1)?.options.hu, 'Hu dengan set terbuka harus muncul');
  }
});

test('menekan Bong pada kartu yang membuat tangan lengkap otomatis menang', () => {
  const used = new Set();
  const r = new Round({ dealer: 0 });
  r.hands = ['111222333p 99m 3z', '123b 456p 789m 11z 22z', '678p 678m 44z 666z 4z', '1235679m 33b 55b 7z'].map((h) => idsFor(kinds(h), used));
  const d = idsFor(kinds('1z'), used)[0];
  r.hands[0].push(d);
  r.wall = r.wall.filter((t) => !used.has(t) && kindOf(t) < 34);
  r.phase = 'turn'; r.turn = 0; r.flags = { selfDraw: false };
  r.act(0, { type: 'discard', tile: d });
  for (const p of r.pending()) r.act(p.seat, p.seat === 1 ? { type: 'pong' } : { type: 'pass' });
  assert.equal(r.phase, 'end');
  assert.equal(r.result.winner, 1);
  assert.equal(r.result.from, 0);
});

test('kong tertutup tidak terlihat oleh lawan (jenis & kartu), terlihat oleh pemiliknya', () => {
  const r = new Round({ dealer: 0 }).start();
  const tiles = [0, 1, 2, 3];
  r.melds[1].push({ type: 'kong', kind: 0, tiles, concealed: true, from: null });
  assert.equal(r.viewFor(0).melds[1][0].kind, null);
  assert.deepEqual(r.viewFor(0).melds[1][0].tiles, []);
  assert.equal(r.viewFor(1).melds[1][0].kind, 0);
  assert.equal(r.viewFor(2, [1]).melds[1][0].kind, 0); // bot pengintip
});

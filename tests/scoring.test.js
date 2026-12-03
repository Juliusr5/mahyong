import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreHand, payments, special, PAYOUT, START_CHIPS } from '../js/scoring.js';
import { kinds } from './helpers.js';

const sc = (h, ctx = {}) => scoreHand({ kinds: kinds(h), melds: [], ...ctx });
const ron = (h, ctx) => sc(h, { selfDrawn: false, ...ctx });
const tsu = (h, ctx) => sc(h, { selfDrawn: true, ...ctx });

test('modal awal 300 Kecik', () => assert.equal(START_CHIPS, 300));
test('chicken: dari buangan 20, cu mo 10 per orang', () => {
  assert.equal(ron('123b 456p 789m 444m 55p').key, 'chicken');
  assert.equal(ron('123b 456p 789m 444m 55p').fan, 20);
  const t = tsu('123b 456p 789m 444m 55p');
  assert.equal(t.each, 10);
  assert.equal(t.fan, 30);
});
test('tui tui hu 50 / 10 per orang', () => {
  const r = ron('111b 999p 333m 555z 77p');
  assert.equal(r.key, 'tuiTuiHu'); assert.equal(r.fan, 50);
  assert.equal(tsu('111b 999p 333m 555z 77p').each, 10);
});
test('jao it 50 / 30 per orang, it sik 100 / 60', () => {
  assert.equal(ron('123b 456b 789b 111z 99b').key, 'jaoIt');
  assert.equal(ron('123b 456b 789b 111z 99b').fan, 50);
  assert.equal(tsu('123b 456b 789b 111z 99b').each, 30);
  assert.equal(tsu('123b 456b 789b 111z 99b').fan, 90);
  const p = tsu('123b 456b 789b 111b 99b');
  assert.equal(p.key, 'itSik'); assert.equal(p.each, 60); assert.equal(p.fan, 180);
});
test('ji tue 70 / 45 per orang, ji tue jao it 100 / 60', () => {
  assert.equal(ron('11b 55b 22p 88p 33m 11z 77z').key, 'jiTue');
  assert.equal(ron('11b 55b 22p 88p 33m 11z 77z').fan, 70);
  assert.equal(tsu('11b 55b 22p 88p 33m 11z 77z').each, 45);
  assert.equal(ron('11b 22b 44b 55b 77b 88b 99b').key, 'jiTueJaoIt');
});
test('bong bong jao it (dengan atau tanpa kehormatan) 100 / 60', () => {
  assert.equal(ron('111b 333b 777b 555z 99b').key, 'bongBongJaoIt');
  assert.equal(ron('111b 333b 777b 555b 99b').key, 'bongBongJaoIt'); // lebih tinggi dari tui tui hu
  assert.equal(ron('111b 333b 777b 555b 99b').fan, 100);
});
test('pola lama tidak bernilai: bong naga tetap chicken', () => {
  assert.equal(ron('555z 123b 456p 789m 11m').key, 'chicken');
});
test('bonus tangan sisa 1 kartu: +15 dari buangan, +5 per orang cu mo', () => {
  const melds = [{ type: 'pong', kind: 0 }, { type: 'pong', kind: 9 }, { type: 'chi', kind: 18 }, { type: 'pong', kind: 30 }];
  const r = scoreHand({ kinds: kinds('55p'), melds, selfDrawn: false });
  assert.equal(r.key, 'chicken'); assert.equal(r.fan, 35);
  const t = scoreHand({ kinds: kinds('55p'), melds, selfDrawn: true });
  assert.equal(t.each, 15);
});
test('menang langsung: tiga kong & tujuh bunga', () => {
  assert.equal(special('threeKong', false).fan, 70);
  assert.equal(special('threeKong', true).each, 45);
  assert.equal(special('sevenFlowers', true).each, 45);
});
test('tidak lengkap -> null', () => assert.equal(ron('123b 456b 789p 234m 56m'), null));
test('pembayaran: dari buangan hanya pembuang, cu mo tiap lawan', () => {
  assert.deepEqual(payments(1, 3, ron('123b 456p 789m 444m 55p')), [0, 20, 0, -20]);
  assert.deepEqual(payments(1, null, tsu('123b 456b 789b 111b 99b')), [-60, 180, -60, -60]);
  assert.equal(Object.keys(PAYOUT).length, 9);
});

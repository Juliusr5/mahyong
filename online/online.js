// Mahjong Alung Online: lobby dengan kode meja, ruang tunggu, dan permainan bersama.
// Browser room master menjadi "tuan rumah": menjalankan Round + bot, lalu membagikan
// keadaan publik ke semua pemain dan tangan pribadi hanya ke pemiliknya (priv/<kode>/<uid>).
import { Round, newMatch, applyResult } from '../js/rules.js';
import { kindOf, tileName } from '../js/tiles.js';
import * as UI from '../js/ui.js';
import * as Sound from '../js/sound.js';
import { decide } from '../js/bot/brain.js';
import { connect, isLocal } from './net.js?v=44';
import { startTalk, toggleChat, toggleVoice } from './talk.js?v=44';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BOTS = [['Pak Agus', 'agresif'], ['Pak Wawan', 'seimbang'], ['Pak Roti', 'hati-hati']];
const BOT_DELAY = 1100;
const ONLINE_VERSION = '44'; // samakan dengan versi game utama agar mudah dicek di HP
// Privasi: data meja di server hanya ada selama meja dipakai. Meja dihapus seluruhnya (termasuk chat) saat ditutup
// atau ditinggal semua pemain; meja yang terbengkalai (room master tidak aktif > 1 jam) dihapus oleh pengunjung berikutnya.
const IDLE_MS = 60 * 60 * 1000;
const HEARTBEAT_MS = 5 * 60 * 1000;

let net = null, code = null, room = null, mySeat = -1, isHost = false;
let pub = null, priv = null;
const unsubs = [];
const ui = { req: null, reqId: null, selected: null, fresh: null, level: 'sedang', marks: null };

// ---------- Awal ----------
UI.initArt();
document.body.classList.add('big'); // kartu besar seperti game utama
document.addEventListener('pointerdown', () => Sound.unlock(), { passive: true });
$('ol-name').value = localStorage.getItem('mjonline.name') || '';
const urlCode = new URLSearchParams(location.search).get('meja');
// cadangan permainan room master di HP ini: hanya untuk meja yang sedang dibuka, sisanya dibuang
try {
  for (const k of Object.keys(localStorage)) if (k.startsWith('mjonline.host.') && k !== 'mjonline.host.' + (urlCode || '').toUpperCase()) localStorage.removeItem(k);
} catch { /* abaikan */ }
if (urlCode) $('ol-code').value = urlCode.toUpperCase();
status(isLocal() ? 'Mode uji lokal (Firebase belum diatur): buka beberapa tab untuk mencoba.' : '');
$('ol-version').textContent = 'Versi ' + ONLINE_VERSION;
window.__olReady = true; // skrip berhasil dimuat (lihat penjaga error di index.html)

function status(t) { $('ol-status').textContent = t; $('ol-status').style.color = ''; }
function myName() {
  const n = $('ol-name').value.trim().slice(0, 12);
  if (n) localStorage.setItem('mjonline.name', n);
  return n;
}
let netP = null;
async function ensureNet() {
  if (!net) {
    status('Menyambung…');
    netP = netP || connect().catch((e) => { netP = null; throw e; }); // sekali saja: Firebase tidak boleh diinisialisasi dua kali
    const slow = new Promise((_, no) => setTimeout(() => no(new Error('Tidak bisa tersambung ke server. Cek internet, atau buka link di Safari/Chrome (bukan dari dalam WhatsApp), lalu coba lagi.')), 15000));
    net = await Promise.race([netP, slow]);
    status(isLocal() ? 'Mode uji lokal.' : '');
    sweep();
  }
  return net;
}

// Hapus seluruh data satu meja di server (sekaligus, satu kali tulis). h = kelompok jam meja di idle/.
function wipe(c, h) {
  const u = { [`rooms/${c}`]: null, [`priv/${c}`]: null, [`secret/${c}`]: null, [`rtc/${c}`]: null, [`expiry/${c}`]: null };
  if (h != null) u[`idle/${h}/${c}`] = null;
  return net.update('', u);
}

// Meja terbengkalai. Tiap meja aktif tercatat di idle/<jam>/<kode>; room master memindahkannya ke jam terbaru tiap 5 menit.
// Satu kelompok jam baru bisa dibaca kalau sudah > 1 jam tidak ditulisi (aturan Firebase), jadi isinya hanya meja yang
// room masternya sudah lama tidak aktif; kode meja yang masih dipakai tidak pernah terlihat orang lain.
// Siapa pun yang membuka halaman ini menghapus meja-meja itu, mulai dari jam yang tercatat di sweep/.
const hourNow = () => Math.floor(net.serverNow() / 3600000);
async function sweep() {
  try {
    const H = hourNow();
    let from = await net.get('sweep');
    if (typeof from !== 'number' || from < H - 24 * 14) from = H - 48;
    let done = from;
    for (let h = from; h <= H - 2 && h < from + 48; h++) {
      let b;
      try { b = await net.get(`idle/${h}`); } catch { break; } // kelompok ini masih dipakai: lanjutkan lain kali
      for (const c of Object.keys(b || {})) {
        if (c === '_t') continue;
        await wipe(c, h).catch(() => net.remove(`idle/${h}/${c}`)).catch((e) => console.warn('gagal menghapus meja lama', c, e));
      }
      if (b) await net.remove(`idle/${h}/_t`).catch(() => {});
      done = h + 1;
    }
    if (done > from) await net.set('sweep', done);
  } catch (err) { console.warn('pembersihan meja lama dilewati', err); }
}

// Room master menandai meja masih aktif (waktu server); dipakai untuk menghapus meja terbengkalai.
function touch(c = code, prev = room?.meta?.idleH) {
  if (!net || !c || (c === code && !isHost && room)) return Promise.resolve();
  const h = hourNow();
  const u = { [`expiry/${c}`]: net.now, [`idle/${h}/${c}`]: true, [`idle/${h}/_t`]: net.now };
  if (prev !== h) {
    u[`rooms/${c}/meta/idleH`] = h;
    if (prev != null) u[`idle/${prev}/${c}`] = null;
  }
  return net.update('', u).catch((e) => console.warn('penanda meja aktif gagal', e));
}
setInterval(() => touch(), HEARTBEAT_MS);

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-ol]');
  if (!b) return;
  const a = b.dataset.ol;
  try {
    if (a === 'create') await createRoom();
    if (a === 'join') await joinRoom($('ol-code').value.trim().toUpperCase());
    if (a === 'start') await hostStart();
    if (a === 'share') share();
    if (a === 'leave') await leave();
  } catch (err) {
    console.error(err);
    status('Gagal: ' + (err.message || err));
  }
});

$('ol-level').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-v]');
  if (b && isHost) net.update(`rooms/${code}/meta`, { level: b.dataset.v });
});

// ---------- Lobby ----------
async function createRoom() {
  const name = myName();
  if (!name) return status('Isi namamu dulu.');
  await ensureNet();
  const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do c = Array.from({ length: 4 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join('');
  while (await net.get(`rooms/${c}/meta`));
  await net.set(`rooms/${c}/meta`, { host: net.uid, hostSeat: '0', status: 'lobby', level: 'sedang', created: Date.now() });
  await net.set(`rooms/${c}/players/0`, { uid: net.uid, name });
  await touch(c, null);
  Sound.say('Meja dibuat');
  enterRoom(c);
}

async function joinRoom(c) {
  const name = myName();
  if (!name) return status('Isi namamu dulu.');
  if (!/^[A-Z0-9]{4}$/.test(c)) return status('Kode meja harus 4 huruf/angka.');
  await ensureNet();
  const meta = await net.get(`rooms/${c}/meta`);
  if (!meta || meta.status === 'closed') return status('Meja tidak ditemukan (mungkin sudah ditutup).');
  const players = (await net.get(`rooms/${c}/players`)) || {};
  let seat = [0, 1, 2, 3].find((s) => players[s]?.uid === net.uid);
  // orang yang sama dari perangkat/aplikasi lain (mis. Safari vs ikon layar utama): ambil alih kursinya
  const hs = hostSeatOf(meta);
  const same = [0, 1, 2, 3].find((s) => s !== hs && players[s] && players[s].name.trim().toLowerCase() === name.toLowerCase());
  if (seat === undefined && players[hs]?.name.trim().toLowerCase() === name.toLowerCase()) return status('Nama ini dipakai room master. Buka dari aplikasi/perangkat yang dipakai untuk membuat meja.');
  if (seat === undefined && same !== undefined) { seat = same; await net.set(`rooms/${c}/players/${seat}`, { uid: net.uid, name: players[same].name, online: true }); }
  if (seat === undefined) {
    // juga saat permainan sudah berjalan: ambil kursi yang dimainkan bot (room master menyerahkannya)
    seat = [1, 2, 3].find((s) => !players[s]);
    if (seat === undefined) return status('Meja sudah penuh (4 orang).');
    await net.set(`rooms/${c}/players/${seat}`, { uid: net.uid, name, online: true });
  }
  Sound.say('Selamat bergabung');
  enterRoom(c);
}

function enterRoom(c) {
  ui.answered = null; ui.reqId = null; ui.req = null; lastRound = -1; lastLogLen = 0;
  code = c;
  unsubs.push(net.onConnected(() => { if (code === c && !document.hidden) markOnline(c); }));
  unsubs.push(startTalk(net, c, localStorage.getItem('mjonline.name') || 'Pemain'));
  const p = new URLSearchParams(location.search).get('p');
  history.replaceState(null, '', `?meja=${c}${isLocal() ? '&lokal=1' : ''}${p ? '&p=' + p : ''}`);
  // hanya pemain yang duduk di meja boleh membaca isi meja (termasuk chat); kalau tidak lagi, meja ditinggalkan
  unsubs.push(net.on(`rooms/${c}`, onRoom, () => lostRoom()));
  unsubs.push(net.on(`priv/${c}/${net.uid}`, (v) => { priv = v ? JSON.parse(v) : null; renderGame(); }, () => {}));
}

// Lapor 'masih terhubung'; saat HP terputus/aplikasi ditutup, server menandai offline otomatis.
async function markOnline(c) {
  const players = (await net.get(`rooms/${c}/players`)) || {};
  const s = [0, 1, 2, 3].find((x) => players[x]?.uid === net.uid);
  if (s === undefined) return;
  await net.update(`rooms/${c}/players/${s}`, { online: true });
  dcPath = `rooms/${c}/players/${s}`;
  net.updateOnDisconnect(dcPath, { online: false });
}
let dcPath = null; // penanda offline otomatis yang terpasang di server; dibatalkan saat keluar meja

function share() {
  const url = `${location.origin}${location.pathname}?meja=${code}`;
  const text = `Ayo main Mahjong Alung! Kode meja: ${code}`;
  if (navigator.share) navigator.share({ title: 'Mahjong Alung', text, url }).catch(() => {});
  else navigator.clipboard?.writeText(`${text} ${url}`).then(() => UI.toast('Link disalin'));
}

let leaving = false;
async function leave() {
  if (!code || leaving) return;
  leaving = true;
  const c = code, seat = mySeat, players = room?.players || {}, st = room?.meta?.status, idleH = room?.meta?.idleH;
  // room master keluar di tengah permainan: serahkan meja ke pemain lain yang masih online (meja tidak ditutup)
  const heir = isHost && st === 'playing' ? nextHost(players, seat) : undefined;
  const others = [0, 1, 2, 3].some((s) => s !== seat && players[s] && players[s].online !== false);
  if (heir !== undefined && H) publish();
  const wasHost = isHost;
  stopListening();
  try {
    if (dcPath) await net.cancelOnDisconnect(dcPath);
    dcPath = null;
    if (heir !== undefined) {
      await net.update(`rooms/${c}/players/${seat}`, { online: false });
      await net.update(`rooms/${c}/meta`, { host: players[heir].uid, hostSeat: String(heir) });
    } else if (wasHost || (seat >= 0 && !others)) await wipe(c, idleH); // meja selesai: hapus semua datanya, termasuk chat
    else if (st === 'lobby' && seat >= 0) await net.remove(`rooms/${c}/players/${seat}`);
    else if (seat >= 0) await net.update(`rooms/${c}/players/${seat}`, { online: false });
  } catch (err) { console.warn('gagal keluar dengan rapi', err); }
  await forgetLocal(c);
  history.replaceState(null, '', homeUrl());
  UI.showScreen('screen-menu');
  leaving = false;
}

// Meja hilang dari bawah kaki: ditutup/dihapus, atau kursiku diambil dari perangkat lain.
async function lostRoom() {
  if (!code || leaving) return;
  leaving = true;
  const c = code;
  stopListening();
  let msg = 'Meja sudah ditutup';
  try { if (await net.get(`rooms/${c}/meta`)) msg = 'Kamu masuk dari perangkat lain'; } catch { /* abaikan */ }
  try { if (dcPath) await net.cancelOnDisconnect(dcPath); } catch { /* abaikan */ }
  dcPath = null;
  await forgetLocal(c);
  UI.closeModal();
  UI.toast(msg, 2500);
  history.replaceState(null, '', homeUrl());
  UI.showScreen('screen-menu');
  leaving = false;
}

// alamat tanpa kode meja (mode uji lokal & pemain uji tetap dipertahankan)
function homeUrl() {
  const p = new URLSearchParams(location.search).get('p');
  const q = [isLocal() ? 'lokal=1' : '', p ? 'p=' + p : ''].filter(Boolean).join('&');
  return location.pathname + (q ? '?' + q : '');
}

function stopListening() {
  unsubs.splice(0).forEach((u) => u());
  dropHost();
  clearTimeout(hostTimer); hostTimer = null;
}

// Bersihkan semua yang tersisa di HP ini dan hapus akun anonim (meja berikutnya memakai identitas baru).
async function forgetLocal(c) {
  try { localStorage.removeItem('mjonline.host.' + c); } catch { /* abaikan */ }
  code = null; room = null; pub = null; priv = null; H = null; mySeat = -1; isHost = false;
  const n = net;
  net = null; netP = null;
  try { await n?.forget(); } catch (err) { console.warn(err); }
}

function onRoom(r) {
  if (!r || !r.meta || r.meta.status === 'closed') return lostRoom();
  room = r;
  const players = r.players || {};
  mySeat = [0, 1, 2, 3].find((s) => players[s]?.uid === net.uid) ?? -1;
  if (mySeat < 0) return lostRoom();
  // perangkat lama yang terputus bisa menandai kursi ini offline; selama aku masih membuka game, tandai online lagi
  if (mySeat >= 0 && players[mySeat].online === false && !document.hidden && !leaving) net.update(`rooms/${code}/players/${mySeat}`, { online: true });
  const wasHost = isHost;
  isHost = r.meta.host === net.uid;
  if (wasHost && !isHost) dropHost(); // room master sudah pindah ke perangkat lain
  if (!wasHost && isHost) touch();
  if (!wasHost && isHost && r.meta.status === 'playing') UI.toast('Kamu sekarang room master', 2500);
  ui.level = r.meta.level || 'sedang';
  if (isHost && !hostListening) listenActions();
  if (r.meta.status === 'lobby') return renderLobby(players);
  if (!isHost && mySeat >= 0) watchHost(players, r.meta);
  pub = r.state ? JSON.parse(r.state) : null;
  if (isHost && !H) hostResume();
  if (isHost && H) syncSeats(players);
  UI.showScreen('screen-game');
  renderGame();
}

function renderLobby(players) {
  UI.showScreen('screen-lobby');
  $('ol-roomcode').textContent = code;
  $('ol-players').innerHTML = [0, 1, 2, 3].map((s) => {
    const p = players[s];
    if (!p) return `<li class="bot"><span>🤖 ${BOTS[s - 1]?.[0] || 'Bot'}</span><span class="tag">kursi kosong → bot</span></li>`;
    const tags = [s === hostSeatOf(room?.meta) ? 'room master' : '', p.uid === net.uid ? 'kamu' : '', p.online === false ? 'offline' : ''].filter(Boolean).join(' · ');
    return `<li class="${p.uid === net.uid ? 'me' : ''}"><span>${escapeHTML(p.name)}</span><span class="tag">${tags}</span></li>`;
  }).join('');
  $('ol-hostbox').hidden = !isHost;
  $('ol-wait').hidden = isHost;
  document.querySelectorAll('#ol-level button').forEach((b) => b.classList.toggle('on', b.dataset.v === ui.level));
}

const escapeHTML = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Tuan rumah (room master) ----------
let H = null; // { round, match, names, humans: {seat: uid}, busy }
let hostListening = false;
const isHuman = (s) => H && H.humans[s] !== undefined;

let actionsUnsub = null;
function listenActions() {
  hostListening = true;
  actionsUnsub = net.on(`rooms/${code}/actions`, (acts) => { if (acts) onActions(acts); });
  unsubs.push(() => { actionsUnsub?.(); actionsUnsub = null; hostListening = false; });
}

function dropHost() {
  actionsUnsub?.(); actionsUnsub = null; hostListening = false;
  for (const s of Object.keys(offlineTimers)) { clearTimeout(offlineTimers[s]); delete offlineTimers[s]; }
  H = null;
}

// ---------- Pindah room master ----------
// Kursi room master (meta.hostSeat, disimpan sebagai teks agar mudah dicek di aturan Firebase); meja lama: kursi 0.
const hostSeatOf = (meta) => Number(meta?.hostSeat ?? 0);
// pengganti: pemain online dengan nomor kursi terkecil, selain kursi yang ditinggalkan
const nextHost = (players, skip) => [0, 1, 2, 3].find((s) => s !== skip && players[s] && players[s].online !== false);

let hostTimer = null;
function watchHost(players, meta) {
  const hp = players[hostSeatOf(meta)];
  if (hp && hp.online !== false) { clearTimeout(hostTimer); hostTimer = null; return; }
  if (!hostTimer) hostTimer = setTimeout(takeOver, 20000);
}

// Room master terputus > 20 detik: pemain pengganti mengambil alih dan melanjutkan dari data permainan terakhir.
async function takeOver() {
  hostTimer = null;
  const r = room;
  if (!r || !code || isHost || r.meta.status !== 'playing' || mySeat < 0) return;
  const players = r.players || {};
  const hs = hostSeatOf(r.meta);
  if (players[hs] && players[hs].online !== false) return;
  if (nextHost(players, hs) !== mySeat) { hostTimer = setTimeout(takeOver, 10000); return; } // giliran orang lain; cek lagi nanti
  try {
    await net.update(`rooms/${code}/meta`, { host: net.uid, hostSeat: String(mySeat) });
  } catch (err) { console.warn('gagal mengambil alih room master', err); hostTimer = setTimeout(takeOver, 10000); }
}

// Pemain yang terputus > 15 detik digantikan bot; kalau kembali (atau masuk dari perangkat lain), kursinya dikembalikan.
const offlineTimers = {};
function syncSeats(players) {
  let changed = false;
  for (let s = 0; s < 4; s++) {
    if (s === mySeat) continue; // kursi room master sendiri
    const p = players[s];
    const here = p && p.online !== false;
    if (here) {
      clearTimeout(offlineTimers[s]); delete offlineTimers[s];
      if (H.humans[s] !== p.uid) { H.humans[s] = p.uid; H.names[s] = p.name; changed = true; }
    } else if (H.humans[s] !== undefined && !offlineTimers[s]) {
      offlineTimers[s] = setTimeout(() => {
        delete offlineTimers[s];
        const q = room?.players?.[s];
        if (!H || (q && q.online !== false)) return;
        UI.toast(`${H.names[s]} keluar — digantikan bot`, 2500);
        delete H.humans[s];
        H.names[s] = botName(s, q);
        publish(); pump();
      }, 15000);
    }
  }
  if (changed) { publish(); pump(); }
}

async function hostStart() {
  if (!isHost || room?.meta?.status !== 'lobby') return; // hanya room master, sekali
  const players = room.players || {};
  const humans = {};
  for (let s = 0; s < 4; s++) if (players[s] && (s === mySeat || players[s].online !== false)) humans[s] = players[s].uid;
  const names = [0, 1, 2, 3].map((s) => (humans[s] !== undefined ? players[s].name : botName(s)));
  H = { match: newMatch('endless'), names, humans, round: null, busy: false };
  await net.update(`rooms/${code}/meta`, { status: 'playing' });
  newRound();
}

const botName = (s, p) => `[Bot] ${p?.name || BOTS[s - 1]?.[0] || 'Pak Bot'}`;

// Room master (lama yang memuat ulang, atau pengganti) melanjutkan permainan dari data terakhir:
// secret/<kode> di server (hanya bisa dibaca room master), cadangannya simpanan lokal.
let resuming = false;
async function hostResume() {
  if (resuming) return;
  resuming = true;
  try {
    let s = null;
    try { const v = await net.get(`secret/${code}`); s = v ? JSON.parse(v) : null; } catch (err) { console.warn(err); }
    if (!s) s = JSON.parse(localStorage.getItem('mjonline.host.' + code) || 'null');
    if (!s || !isHost || H) return;
    H = { ...s, round: Round.fromJSON(s.round), busy: false };
    // pemain yang sedang offline (termasuk room master lama) dimainkan bot sampai kembali
    const players = room?.players || {};
    for (const k of Object.keys(H.humans)) {
      const p = players[k];
      if (Number(k) !== mySeat && (!p || p.online === false)) { delete H.humans[k]; H.names[k] = botName(Number(k), p); }
    }
    H.humans[mySeat] = net.uid;
    H.names[mySeat] = players[mySeat]?.name || H.names[mySeat];
    syncSeats(players);
    publish();
    pump();
  } catch (err) { console.warn('gagal melanjutkan permainan', err); H = null; } finally { resuming = false; }
}

function newRound() {
  for (let s = 0; s < 4; s++) if (H.match.chips[s] <= 0 && !isHuman(s)) H.match.chips[s] = 300;
  H.roundNo = (H.roundNo || 0) + 1;
  H.round = new Round({ dealer: H.match.dealer, roundWind: H.match.roundWind }).start();
  publish();
  pump();
}

// unik per meja & per ronde: penanda giliran yang sudah dijawab di meja/ronde lain tidak boleh menyembunyikan giliran baru
function reqId() { return `${code}-${H.roundNo}-${H.round.log.length}`; }

function publish() {
  const r = H.round;
  const end = r.phase === 'end';
  const state = {
    names: H.names, roundNo: H.roundNo, reqId: reqId(),
    match: { chips: H.match.chips, handNo: H.match.handNo, roundWind: H.match.roundWind, dealer: H.match.dealer },
    melds: end ? r.melds : r.melds.map((ms) => ms.map((m) => (m.concealed ? { type: m.type, concealed: true, kind: null, tiles: [], from: m.from } : m))), flowers: r.flowers, discards: r.discards, discardLog: r.discardLog,
    handCounts: r.hands.map((h) => h.length), wallCount: r.wall.length, turn: r.turn, phase: r.phase,
    dealer: r.dealer, roundWind: r.roundWind, bonus: r.bonus, log: r.log.slice(-30), logLen: r.log.length,
    result: end ? r.result : null, hands: end ? r.hands : null,
  };
  net.set(`rooms/${code}/state`, JSON.stringify(state));
  const pend = new Map(r.pending().map((p) => [p.seat, p]));
  const id = reqId();
  for (const [s, uid] of Object.entries(H.humans)) {
    const p = pend.get(Number(s));
    net.set(`priv/${code}/${uid}`, JSON.stringify({
      hand: r.hands[s], melds: r.melds[s], drawn: r.turn === Number(s) ? r.drawn : null,
      req: p ? { type: p.type, options: p.options } : null, reqId: p ? id : null,
    }));
  }
  const snap = JSON.stringify({ match: H.match, names: H.names, humans: H.humans, roundNo: H.roundNo, round: r.toJSON() });
  net.set(`secret/${code}`, snap).catch((e) => console.warn(e)); // untuk room master pengganti
  try { localStorage.setItem('mjonline.host.' + code, snap); } catch { /* penuh */ }
}

async function pump() {
  if (!H || H.busy) return;
  H.busy = true;
  const me = H; // keluar meja / pindah room master di tengah jalan: berhenti
  try {
    while (H === me && H.round.phase !== 'end') {
      const pend = H.round.pending();
      const bots = pend.filter((p) => !isHuman(p.seat));
      if (!bots.length) break; // tunggu jawaban pemain manusia
      if (H.round.phase === 'turn') await sleep(BOT_DELAY);
      if (H !== me) return;
      if (H.round.pending()[0]?.seat !== bots[0].seat && H.round.phase === 'turn') continue;
      for (const p of bots) {
        if (H.round.phase === 'end' || !H.round.pending().some((q) => q.seat === p.seat)) continue;
        const style = BOTS[p.seat - 1]?.[1];
        H.round.act(p.seat, decide(H.round.viewFor(p.seat), p, { level: ui.level, style, budgetMs: 150 }));
      }
      publish();
      if (H.round.phase === 'claim' && H.round.claim && H.round.claim.opts.size) await sleep(250);
    }
    if (H !== me) return;
    if (H.round.phase === 'end' && !H.round.result.applied) {
      applyResult(H.match, H.round.result);
      H.round.result.applied = true;
    }
    publish();
  } catch (err) {
    console.error('bot macet', err);
  } finally {
    me.busy = false;
  }
}
// jaring pengaman: kalau ada giliran bot yang tertinggal (mis. timer tertunda di latar belakang), jalankan lagi
setInterval(() => {
  if (isHost && H && !H.busy && H.round && H.round.phase !== 'end' && H.round.pending().some((p) => !isHuman(p.seat))) pump();
}, 3000);

async function onActions(acts) {
  if (!H) return;
  for (const [key, a] of Object.entries(acts)) {
    net.remove(`rooms/${code}/actions/${key}`);
    if (a.next && H.round.phase === 'end' && a.uid === net.uid) { newRound(); continue; }
    const seat = Number(Object.keys(H.humans).find((s) => H.humans[s] === a.uid));
    if (Number.isNaN(seat) || a.reqId !== reqId()) continue; // aksi basi / bukan miliknya
    if (!H.round.pending().some((p) => p.seat === seat)) continue;
    try { H.round.act(seat, a.action); } catch (err) { console.warn('aksi ditolak', err); }
  }
  publish();
  pump();
}

// ---------- Tampilan pemain ----------
// Keadaan publik diputar supaya kursiku selalu di bawah (indeks 0).
function displayRound() {
  const me = mySeat;
  const rel = (s) => (s - me + 4) % 4;
  const rot = (arr) => [0, 1, 2, 3].map((i) => arr[(me + i) % 4]);
  const counts = rot(pub.handCounts);
  return {
    hands: [priv?.hand || [], ...[1, 2, 3].map((i) => new Array(counts[i]).fill(-1))],
    melds: rot(pub.melds).map((ms, i) => (i === 0 && priv?.melds ? priv.melds : ms)), flowers: rot(pub.flowers), discards: rot(pub.discards),
    discardLog: pub.discardLog.map((d) => ({ ...d, seat: rel(d.seat) })),
    wall: { length: pub.wallCount }, phase: pub.phase, turn: rel(pub.turn), drawn: priv?.drawn ?? null,
    dealer: rel(pub.dealer), roundWind: pub.roundWind, bonus: rot(pub.bonus),
    seatWind: (s) => ((s + me) - pub.dealer + 4) % 4,
  };
}

let lastLogLen = 0, lastRound = -1;
function renderGame() {
  if (!pub || mySeat < 0 || !room || room.meta.status !== 'playing') return;
  for (let i = 0; i < 4; i++) UI.PLAYERS[i].name = i === 0 ? 'Kamu' : pub.names[(mySeat + i) % 4];
  const dr = displayRound();
  const dm = { chips: [0, 1, 2, 3].map((i) => pub.match.chips[(mySeat + i) % 4]), handNo: pub.match.handNo };
  // peristiwa baru: suara & animasi buangan
  const fresh = {};
  if (pub.roundNo !== lastRound) { lastRound = pub.roundNo; lastLogLen = pub.logLen; UI.closeModal(); }
  const newEvents = pub.log.slice(Math.max(0, pub.log.length - (pub.logLen - lastLogLen)));
  lastLogLen = pub.logLen;
  for (const e of newEvents) try { announce(e, fresh); } catch (err) { console.warn(err); } // suara gagal tidak boleh menghentikan tampilan
  ui.fresh = fresh;
  // tampilkan pilihan hanya kalau data pribadi cocok dengan giliran yang sedang berlaku di meja
  const valid = priv?.req && priv.reqId === pub.reqId && priv.reqId !== ui.answered;
  const newReq = valid && priv.reqId !== ui.reqId;
  ui.req = valid ? priv.req : null;
  if (valid) ui.reqId = priv.reqId;
  if (newReq) { ui.selected = null; try { alertReq(ui.req); } catch (err) { console.warn(err); } }
  UI.render(dr, dm, ui);
  renderActions();
  if (pub.phase === 'end' && pub.result && !UI.modalOpen()) showResult();
}

function announce(e, fresh) {
  const who = e.seat === mySeat ? 'Kamu' : pub.names[e.seat].replace(/^\[Bot\] /, '');
  if (e.type === 'discard') {
    fresh.discard = e.tile;
    Sound.play('tile');
    if (e.seat !== mySeat) Sound.say(tileName(kindOf(e.tile)).toLowerCase());
  }
  if (e.type === 'pong' || e.type === 'chi' || e.type === 'kong') {
    const w = { pong: 'bong', chi: 'ciak' }[e.type] || e.type;
    Sound.play('claim');
    UI.toast(`${who}: ${w[0].toUpperCase() + w.slice(1)}!`);
    Sound.say(`${who} ${w}`);
  }
  if (e.type === 'bonus') UI.toast(`${who}: bonus ${e.reason} +${e.amount}`, 1300);
  if (e.type === 'tsumo' || e.type === 'hu') Sound.say(`${who} menang`);
}

function alertReq(req) {
  if (!req) return;
  const o = req.options;
  if (req.type === 'turn' ? o.tsumo : o.hu) { Sound.play('alert'); Sound.say('Bisa hu!'); }
  else if (req.type !== 'turn') { Sound.play('alert'); Sound.say('Bisa ' + (o.kong ? 'kong' : o.pong ? 'bong' : 'ciak')); }
}

function renderActions() {
  const req = ui.req;
  // akhir ronde: tombol tetap ada di bawah, jadi meja tidak macet kalau jendela hasil sempat tertutup
  if (pub?.phase === 'end') return UI.setActions('<button class="btn" data-res>Lihat hasil</button>' + (isHost ? '<button class="btn gold" data-next>Ronde berikutnya</button>' : ''));
  if (!req) { UI.setActions(`<span class="waiting">Giliran ${pub && pub.turn !== mySeat ? escapeHTML(pub.names[pub.turn]) : ''}…</span>`); return; }
  const o = req.options;
  const b = [];
  if (req.type === 'turn') {
    if (o.tsumo) b.push('<button class="btn gold hu-big" data-a="tsumo">Hu!</button>');
    for (const k of o.kongs) b.push(`<button class="btn" data-a="kong" data-k="${k.kind}">Kong ${o.kongs.length > 1 ? tileName(k.kind) : ''}</button>`);
    b.push(`<button class="btn ${o.tsumo ? '' : 'gold'}" data-a="discard" ${ui.selected === null ? 'disabled' : ''}>Buang</button>`);
  } else {
    if (o.hu) b.push('<button class="btn gold hu-big" data-a="hu">Hu!</button>');
    if (o.kong) b.push('<button class="btn" data-a="kong">Kong</button>');
    if (o.pong) b.push('<button class="btn" data-a="pong">Bong</button>');
    for (const s of o.chi || []) b.push(`<button class="btn chi-opt" data-a="chi" data-s="${s}" aria-label="Ciak ${tileName(s)}">${[s, s + 1, s + 2].map((k) => UI.tileK(k)).join('')}</button>`);
    b.push('<button class="btn" data-a="pass">Lewati</button>');
  }
  UI.setActions(b.join(''));
}

function answer(action) {
  if (!ui.req) return;
  const id = ui.reqId;
  ui.answered = id; // jangan tampilkan lagi pilihan untuk giliran yang sudah dijawab
  // bersihkan dulu: di HP room master, aksi langsung diproses dan giliran berikutnya bisa tampil seketika
  ui.req = null;
  ui.selected = null;
  $('tile-cap').textContent = '';
  UI.setActions('<span class="waiting">Mengirim…</span>');
  net.push(`rooms/${code}/actions`, { uid: net.uid, reqId: id, action });
}

$('actions').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-a]');
  if (!btn || !ui.req) return;
  const a = btn.dataset.a;
  if (a === 'discard') { if (ui.selected !== null) answer({ type: 'discard', tile: ui.selected }); return; }
  if (a === 'kong' && ui.req.type === 'turn') return answer({ type: 'kong', kind: Number(btn.dataset.k) });
  if (a === 'chi') return answer({ type: 'chi', start: Number(btn.dataset.s) });
  answer({ type: a });
});

$('hand').addEventListener('click', (e) => {
  const btn = e.target.closest('.htile');
  if (!btn) return;
  const t = Number(btn.dataset.tile);
  $('tile-cap').textContent = tileName(kindOf(t));
  Sound.play('select');
  if (ui.req?.type !== 'turn') return;
  if (ui.selected === t) return answer({ type: 'discard', tile: t });
  ui.selected = t;
  UI.renderHand(displayRound(), ui);
  renderActions();
});

document.querySelector('.board').addEventListener('click', () => { if (pub) UI.showModal(UI.discardsHTML(displayRound())); });
$('modal').addEventListener('click', (e) => {
  const t = e.target.closest('.zoom .tile');
  if (t && t.title) UI.toast(t.title, 1400, true);
});

function showResult() {
  const res = pub.result;
  const nm = (s) => (s === mySeat ? 'Kamu' : escapeHTML(pub.names[s]));
  let html;
  if (res.type === 'draw') html = '<h2 class="res-title">Seri</h2><p class="res-sub">Dinding habis.</p>';
  else {
    html = `<h2 class="res-title glow">${res.winner === mySeat ? 'Kamu menang!' : nm(res.winner) + ' menang'}</h2>
      <p class="res-sub">${res.from === null ? 'Cu mo — ambil sendiri' : 'Dari buangan ' + nm(res.from)}</p>
      <div class="res-hand"><div class="meld">${res.hand.slice().sort((a, b) => kindOf(a) - kindOf(b)).map((t) => UI.tile(t)).join('')}</div></div>
      <ul class="fan-list">${res.score.items.map((i) => `<li><span>${i.name}</span><b>${i.fan} Kecik</b></li>`).join('')}</ul>`;
  }
  html += '<div class="rule"></div><div class="pay-grid">' + res.payments.map((p, s) =>
    `<span>${nm(s)}</span><span class="${p > 0 ? 'plus' : p < 0 ? 'minus' : 'zero'}">${p > 0 ? '+' : ''}${p}</span><span class="bal">${UI.fmt(pub.match.chips[s])}</span>`).join('') + '</div>';
  html += isHost
    ? '<div class="modal-actions"><button class="btn gold" data-next>Ronde berikutnya</button></div>'
    : '<p class="res-sub" style="margin-top:12px">Menunggu room master memulai ronde berikutnya…</p>';
  UI.showModal(html);
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-m=close]')) UI.closeModal();
  if (e.target.closest('[data-res]') && pub?.result) showResult();
  if (e.target.closest('[data-next]') && isHost && pub?.phase === 'end') { UI.closeModal(); net.push(`rooms/${code}/actions`, { uid: net.uid, next: true }); }
});

// Tombol atas: menu (keluar meja) & suara
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'menu') {
    UI.showModal(`<h2>Menu</h2><p style="text-align:center">Kode meja: <b>${code}</b><br><small style="color:var(--muted)">Versi ${ONLINE_VERSION}</small></p>
      <div class="modal-actions" style="flex-direction:column">
        <button class="btn gold" data-m="close">Kembali ke meja</button>
        <button class="btn" data-m="leave">${isHost && !(room?.meta?.status === 'playing' && nextHost(room.players || {}, mySeat) !== undefined) ? 'Tutup meja (semua keluar)' : 'Keluar meja'}</button></div>`);
  }
  if (b.dataset.act === 'chat') toggleChat();
  if (b.dataset.act === 'voice') { Sound.unlock(); toggleVoice(); }
  if (b.dataset.act === 'mute') {
    const on = b.classList.toggle('off');
    Sound.configure({ sound: !on });
    UI.toast(on ? 'Suara mati' : 'Suara nyala', 800);
  }
});
$('modal').addEventListener('click', (e) => { if (e.target.closest('[data-m=leave]')) { UI.closeModal(); leave(); } });

// Undangan lewat link: langsung isi kode
if (urlCode && localStorage.getItem('mjonline.name')) status(`Kode meja ${urlCode.toUpperCase()} terisi — tekan Gabung.`);

// Pemeriksa versi: kalau server punya versi lebih baru, muat ulang (dengan alamat baru agar tidak memakai simpanan lama).
async function checkUpdate() {
  try {
    const v = (await (await fetch('../version.txt?ts=' + Date.now(), { cache: 'no-store' })).text()).trim();
    if (!v || v === ONLINE_VERSION || new URLSearchParams(location.search).get('v') === v) return; // sudah dicoba: cegah muat ulang berulang
    if (code && room?.meta?.status === 'playing') { UI.toast('Versi baru tersedia — buka ulang game setelah ronde ini', 3000); return; }
    const u = new URL(location.href);
    u.searchParams.set('v', v);
    location.replace(u.toString());
  } catch { /* offline: abaikan */ }
}
checkUpdate();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkUpdate();
  // ditinggal (layar dikunci / pindah aplikasi): langsung lapor offline supaya kursi segera dimainkan bot
  if (!code || mySeat < 0 || leaving) return; // juga room master: kalau dia pergi, pemain lain mengambil alih
  if (document.hidden) net.update(`rooms/${code}/players/${mySeat}`, { online: false });
  else markOnline(code);
});

// Tampilan: render meja, modal, toast. Tidak memegang logika permainan.
import { kindOf, tileName, sortTiles, WIND_NAMES } from './tiles.js';
import { avatarSVG, chipSVG, buildSprite } from './art.js';

export const PLAYERS = [
  { key: 'you', name: 'Kamu', mono: 'K', c1: '#2c7a5c', c2: '#0c3a2a', motif: 'you' },
  { key: 'roti', name: 'Pak Roti', mono: 'R', c1: '#8c2a25', c2: '#3d0d0b', motif: 'wave', style: 'hati-hati' },
  { key: 'wawan', name: 'Pak Wawan', mono: 'W', c1: '#5a3d86', c2: '#1f1236', motif: 'plum', style: 'seimbang' },
  { key: 'agus', name: 'Pak Agus', mono: 'A', c1: '#1f5a86', c2: '#0b2136', motif: 'crane', style: 'agresif' },
];
const WIND_CH = '東南西北';
const $ = (id) => document.getElementById(id);

// Saldo Kecik: kapsul gelap bergaris emas dengan koin.
export const fmt = (n) => Number(n).toLocaleString('id-ID');
export const purse = (n, cls = '') => `<span class="purse ${cls} ${n < 0 ? 'neg' : ''}" aria-label="${fmt(n)} Kecik"><span class="coin">${chipSVG()}</span><b>${fmt(n)}</b></span>`;

export function initArt() {
  $('sprite').innerHTML = buildSprite();
  document.querySelectorAll('.chip-icon').forEach((e) => (e.innerHTML = chipSVG()));
  $('screen-menu').querySelector('.menu-tiles').innerHTML = [31, 9, 32, 27].map((k) => tileK(k)).join('');
}

export function tileK(k, cls = '', attrs = '') {
  return `<div class="tile ${cls}" ${attrs} title="${tileName(k)}"><svg aria-hidden="true"><use href="#tk${k}"/></svg></div>`;
}
export const tile = (id, cls = '') => tileK(kindOf(id), cls);
export const back = (cls = '') => `<div class="tile back ${cls}"></div>`;

// Kong tertutup milik lawan: 4 kartu tertutup sampai ada yang menang (hide), atau kalau jenisnya tidak diketahui.
function meldHTML(m, fresh, hide = false) {
  const cls = fresh ? 'flip' : '';
  if (m.type === 'kong' && m.concealed) {
    if (hide || m.kind == null) return `<div class="meld">${back(cls).repeat(4)}</div>`;
    return `<div class="meld">${back(cls)}${tileK(m.kind, cls)}${tileK(m.kind, cls)}${back(cls)}</div>`;
  }
  const ks = m.tiles.map(kindOf);
  return `<div class="meld">${ks.map((k) => tileK(k, cls)).join('')}</div>`;
}

function badges(r, s) {
  let b = `<span class="badge" title="Angin kursi ${WIND_NAMES[r.seatWind(s)]}">${WIND_CH[r.seatWind(s)]}</span>`;
  if (s === r.dealer) b += `<span class="badge dealer" title="Bandar">庄</span>`;
  return b;
}

// Saldo yang tampil ikut bonus kong/bunga yang sudah dibayar selama ronde berjalan.
const live = (r, match, s) => match.chips[s] + (r.phase !== 'end' && r.bonus ? r.bonus[s] : 0);

function pinfo(r, match, s) {
  const p = PLAYERS[s];
  const turn = r.phase === 'turn' && r.turn === s;
  // tanpa avatar: nama saja, plus angin kursi, tanda bandar, dan saldo Kecik
  const dealer = s === r.dealer ? '<span class="odealer" title="Bandar">庄</span>' : '';
  return `<div class="oname ${turn ? 'turn' : ''}" data-seat="${s}">
    <b>${p.name}</b><span class="owind" title="Angin kursi ${WIND_NAMES[r.seatWind(s)]}">${WIND_CH[r.seatWind(s)]}</span>${dealer}<span class="okecik">${fmt(live(r, match, s))}</span>
  </div>`;
}

export function render(r, match, ui) {
  // info atas
  $('round-info').innerHTML = `<b>Putaran ${WIND_NAMES[r.roundWind]}</b><br>Ronde ${match.handNo} · ${levelName(ui.level)}`;
  // lawan: nama, kartu berdiri, dan set terbukanya di samping nama
  for (const s of [1, 2, 3]) {
    const fl = r.flowers[s].length ? `<div class="pcount">${r.flowers[s].length} bunga</div>` : '';
    const n = r.hands[s].length;
    const stand = `<div class="stand" aria-label="${n} kartu">${'<i></i>'.repeat(n)}<b>${n}</b></div>`;
    const melds = r.melds[s].length ? `<div class="omelds">${r.melds[s].map((m, i) => meldHTML(m, ui.fresh?.meld === `${s}:${i}`, r.phase !== 'end')).join('')}</div>` : '';
    $('opp-' + s).innerHTML = s === 1 ? melds + stand + pinfo(r, match, s) : pinfo(r, match, s) + stand + melds + (s === 2 ? fl : '');
  }
  // tengah meja: buangan digabung per jenis (urut Bambu, Karakter, Lingkaran, kehormatan) + angka jumlahnya,
  // supaya kartunya sedikit dan bisa besar. Urutan waktu lengkap ada di jendela "perbesar".
  const lastD = r.discardLog.at(-1);
  const cur = lastD && !lastD.claimed && r.phase !== 'end' ? lastD : null;
  const counts = new Map();
  for (const d of r.discardLog) if (!d.claimed) counts.set(kindOf(d.tile), (counts.get(kindOf(d.tile)) || 0) + 1);
  const curK = cur ? kindOf(cur.tile) : -1;
  const pool = [...counts].sort((a, b) => a[0] - b[0]).map(([k, n]) =>
    `<div class="pt">${tileK(k, k === curK ? 'last-discard' + (ui.fresh?.discard === cur.tile ? ' fresh' : '') : '', `aria-label="${tileName(k)}${n > 1 ? `, ${n} kartu` : ''}"`)}${n > 1 ? `<b class="pcnt">${n}</b>` : ''}</div>`).join('');
  const strip = cur
    ? `${tile(cur.tile, ui.fresh?.discard === cur.tile ? 'fresh' : '')}<span><b>${tileName(kindOf(cur.tile))}</b><br>dari ${PLAYERS[cur.seat].name}</span>`
    : `<span>Putaran <b>${WIND_NAMES[r.roundWind]}</b></span>`;
  $('center').innerHTML = `<div class="last-strip">${strip}</div><div class="pool" id="pool">${pool}</div>
    <div class="wall-count">${WIND_CH[r.roundWind]} · sisa <b>${r.wall.length}</b> · ketuk untuk perbesar</div>`;
  // saya
  const fl0 = r.flowers[0].map((t) => tile(t)).join('');
  $('me-info').innerHTML = `<div class="avatar ${r.phase === 'turn' && r.turn === 0 ? 'turn' : ''}" data-seat="0">${avatarSVG(PLAYERS[0])}</div>
    <span>Angin kursi <b>${WIND_NAMES[r.seatWind(0)]}</b>${r.dealer === 0 ? ' · <b style="color:#f0b0a8">Bandar</b>' : ''}</span>
    <span class="grow"></span>${purse(live(r, match, 0), 'lg')}`;
  $('me-melds').innerHTML = r.melds[0].map((m, i) => meldHTML(m, ui.fresh?.meld === `0:${i}`)).join('') +
    (fl0 ? `<div class="flowers" style="--w:16px">${fl0}</div>` : '');
  renderHand(r, ui);
}

// Kalau buangan terlalu banyak untuk areanya, kecilkan kartu di area itu saja sampai muat.
export function fitRivers() { const p = $('pool'); if (p) fitRiver(p); }
if (typeof window !== 'undefined') window.addEventListener('resize', () => fitRivers());

function fitRiver(el) {
  el.style.removeProperty('--w');
  if (!el.children.length) return;
  // Simulasikan penyusunan baris (set terbuka tidak terpotong; kong bisa jadi 2 baris di area sempit),
  // lalu cari ukuran kartu terbesar yang muat. Tidak bergantung pada pengukuran ulang tata letak.
  const base = parseFloat(getComputedStyle(el).getPropertyValue('--w')) || 20;
  const cs = getComputedStyle(el);
  const W = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const H = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const items = [...el.children].map((ch) => (ch.classList.contains('rmeld') ? { meld: ch.querySelectorAll('.tile').length } : { meld: 0 }));
  const height = (w) => {
    const rowH = w * 1.36 + w * 0.14;
    let x = 0, lineH = 0, total = 0;
    for (const it of items) {
      let iw, ih;
      if (it.meld) {
        iw = it.meld * w + 2 + 3;
        ih = rowH + 2 + 3;
        if (iw > W) { const per = Math.max(1, Math.floor((W - 2) / w)); ih = Math.ceil(it.meld / per) * rowH + 2 + 3; iw = W; }
      } else { iw = w + 1; ih = rowH + 1; }
      if (x > 0 && x + iw > W + 0.5) { total += lineH; x = 0; lineH = 0; }
      x += iw;
      lineH = Math.max(lineH, ih);
    }
    return total + lineH;
  };
  // mulai dari kartu besar (maks 2,4× ukuran dasar / 72px), kecilkan sampai muat
  let w = Math.min(72, base * 2.4);
  while (w > 10 && height(w) > H - 2) w -= 0.5;
  el.style.setProperty('--w', w + 'px');
}

export function renderHand(r, ui) {
  const hand = r.hands[0];
  const drawn = r.phase === 'turn' && r.turn === 0 && r.drawn !== null && hand.includes(r.drawn) ? r.drawn : null;
  const rest = sortTiles(hand.filter((t) => t !== drawn));
  const list = drawn !== null ? [...rest, drawn] : rest;
  const canPick = ui.req?.type === 'turn';
  $('hand').innerHTML = list.map((t, i) => {
    const cls = ['htile'];
    if (t === ui.selected) cls.push('sel');
    if (t === drawn) cls.push('drawn');
    const tc = [ui.dealing ? 'deal' : '', ui.marks?.[t] || ''].join(' ');
    const style = ui.dealing ? ` style="animation-delay:${i * 35}ms"` : '';
    return `<button class="${cls.join(' ')}" data-tile="${t}" ${canPick ? '' : 'aria-disabled="true"'} aria-label="${tileName(kindOf(t))}">` +
      tile(t, tc).replace('<div class="tile', `<div${style} class="tile`) + '</button>';
  }).join('');
  fitRivers(); // ukur setelah tangan tergambar (tinggi meja bisa berubah)
}

// Isi jendela "perbesar": tiap pemain dengan set terbuka & buangannya dalam ukuran besar.
export function discardsHTML(r) {
  const rows = [0, 1, 2, 3].map((s) => {
    const melds = r.melds[s].map((m) => meldHTML(m, '', s !== 0 && r.phase !== 'end')).join('');
    const disc = r.discardLog.filter((d) => d.seat === s && !d.claimed).map((d) => tile(d.tile)).join('');
    return `<div class="reveal"><div class="reveal-name">${PLAYERS[s].name}</div>
      ${melds ? `<div class="reveal-tiles zoom">${melds}</div>` : ''}
      <div class="reveal-tiles zoom">${disc || '<span style="color:var(--muted);font-size:13px">belum membuang</span>'}</div></div>`;
  }).join('');
  return `<h2>Semua buangan</h2>${rows}<p style="font-size:12px;color:var(--muted);text-align:center">Ketuk kartu untuk melihat namanya.</p>
    <div class="modal-actions sticky"><button class="btn gold" data-m="close">Tutup</button></div>`;
}

export function setActions(html) { $('actions').innerHTML = html; }
export function setHint(text) {
  const el = $('hint-bar');
  el.hidden = !text;
  el.innerHTML = text || '';
}

export function levelName(l) { return { mudah: 'Mudah', sedang: 'Sedang', sulit: 'Sulit' }[l] || l; }

export function showModal(html) {
  $('modal-body').innerHTML = html;
  $('modal').hidden = false;
  $('modal').querySelector('.modal-card').scrollTop = 0;
}
export function closeModal() { $('modal').classList.remove('tut'); $('modal').style.alignItems = ''; document.querySelectorAll('.spot').forEach((e) => e.classList.remove('spot')); $('modal').hidden = true; $('modal-body').innerHTML = ''; }
export const modalOpen = () => !$('modal').hidden;

let toastTimer;
export function toast(msg, ms = 1100, big = false) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.toggle('big', big);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

export function showScreen(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
}

const name = (s) => PLAYERS[s].name;
export function formatLog(e) {
  switch (e.type) {
    case 'discard': return `<b>${name(e.seat)}</b> membuang ${tileName(kindOf(e.tile))}`;
    case 'flower': return `<b>${name(e.seat)}</b> membuka ${tileName(kindOf(e.tile))}`;
    case 'pong': return `<b>${name(e.seat)}</b> bong ${tileName(e.kind)}`;
    case 'chi': return `<b>${name(e.seat)}</b> ciak ${tileName(e.kind)}–${tileName(e.kind + 2).split(' ')[0]}`;
    case 'kong': return `<b>${name(e.seat)}</b> kong ${e.concealed ? 'tertutup ' : e.added ? 'tambahan ' : ''}${tileName(e.kind)}`;
    case 'tsumo': return `<b>${name(e.seat)}</b> menang cu mo!`;
    case 'hu': return `<b>${name(e.seat)}</b> menang dari buangan ${name(e.from)}!`;
    case 'robbed': return `Kong <b>${name(e.seat)}</b> dirampok`;
    case 'bonus': return `<b>${name(e.seat)}</b> dapat bonus ${e.reason} +${e.amount} Kecik`;
    case 'exhausted': return 'Dinding habis — seri';
    default: return null;
  }
}

export function chipHTML(label) { return chipSVG(label); }

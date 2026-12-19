// Obrolan per meja: chat teks + pesan cepat (rooms/<kode>/chat) dan obrolan suara antar-HP (WebRTC).
// Suara: tiap pemain yang menyalakan mikrofon tercatat di rooms/<kode>/voice/<uid>; tawaran/jawaban
// sambungan dikirim lewat rtc/<kode>/<untuk>/<dari> (hanya bisa dibaca penerimanya).
import * as UI from '../js/ui.js';
import * as Sound from '../js/sound.js';

export const QUICK = ['Ayo cepat! ⏰', 'Mantap! 👍', 'Hoki banget 🍀', 'Aduh… 😅', 'Selamat! 🎉', 'Sebentar ya 🙏'];
// shortcut: hanya STUN (gratis); di sebagian jaringan seluler sambungan langsung gagal, tambahkan server TURN kalau sering terjadi
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let T = null; // keadaan obrolan meja yang sedang dibuka

export function startTalk(net, code, myName) {
  stopTalk();
  T = { net, code, myName, unsubs: [], seen: null, unread: 0, voice: null };
  T.unsubs.push(net.on(`rooms/${code}/chat`, onChat, () => {})); // berhenti sendiri kalau meja dihapus
  renderVoiceBtn();
  return stopTalk;
}

export function stopTalk() {
  if (!T) return;
  voiceOff();
  T.unsubs.splice(0).forEach((u) => u());
  T = null;
  $('chat').hidden = true;
}

// ---------- Chat ----------
function onChat(v) {
  const keys = Object.keys(v || {}).sort(); // kunci push urut waktu
  const list = keys.slice(-50).map((k) => v[k]);
  const first = T.seen === null;
  const fresh = first ? [] : keys.filter((k) => !T.seen.has(k)).map((k) => v[k]).filter((m) => m.uid !== T.net.uid);
  T.seen = new Set(keys);
  $('chat-log').innerHTML = list.map((m) =>
    `<div class="msg ${m.uid === T.net.uid ? 'mine' : ''}"><b>${m.uid === T.net.uid ? 'Kamu' : esc(m.name)}</b><span>${esc(m.text)}</span></div>`).join('') ||
    '<p class="chat-empty">Belum ada pesan. Sapa teman semeja!</p>';
  $('chat-log').scrollTop = 1e9;
  if (!fresh.length) return;
  for (const m of fresh) UI.toast(`💬 ${m.name}: ${m.text}`, 3500);
  Sound.play('select');
  if ($('chat').hidden) { T.unread += fresh.length; renderBadge(); }
}

function send(text) {
  text = text.trim().slice(0, 120);
  if (!text || !T) return;
  T.net.push(`rooms/${T.code}/chat`, { uid: T.net.uid, name: T.myName.slice(0, 20), text });
}

function renderBadge() {
  const b = document.querySelector('[data-act=chat] .badge');
  b.textContent = T.unread > 9 ? '9+' : T.unread;
  b.hidden = !T.unread;
}

export function toggleChat() {
  if (!T) return;
  const c = $('chat');
  c.hidden = !c.hidden;
  if (!c.hidden) { T.unread = 0; renderBadge(); $('chat-log').scrollTop = 1e9; }
}

$('chat-quick').innerHTML = QUICK.map((q) => `<button type="button" class="btn" data-quick>${q}</button>`).join('');
$('chat').addEventListener('click', (e) => {
  const q = e.target.closest('[data-quick]');
  if (q) send(q.textContent);
  if (e.target.closest('[data-chat=close]')) $('chat').hidden = true;
});
$('chat-form').addEventListener('submit', (e) => {
  e.preventDefault();
  send($('chat-input').value);
  $('chat-input').value = '';
});

// ---------- Suara ----------
export async function toggleVoice() {
  if (!T) return;
  if (T.voice) { voiceOff(); UI.toast('Mikrofon mati', 1200); return; }
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) return UI.toast('Browser ini belum mendukung obrolan suara', 2500);
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    return UI.toast('Izin mikrofon ditolak. Izinkan mikrofon di pengaturan browser.', 3500);
  }
  if (!T) { stream.getTracks().forEach((t) => t.stop()); return; }
  const { net, code } = T;
  const V = (T.voice = { stream, peers: new Map(), done: new Set(), unsubs: [], names: {} });
  const me = `rooms/${code}/voice/${net.uid}`;
  await net.set(me, T.myName.slice(0, 20));
  net.dropOnDisconnect(me);
  V.unsubs.push(net.on(`rooms/${code}/voice`, (v) => T?.voice === V && syncPeers(v || {}), () => {}));
  V.unsubs.push(net.on(`rtc/${code}/${net.uid}`, (v) => T?.voice === V && onSignal(v || {}), () => {}));
  renderVoiceBtn();
  UI.toast('Mikrofon nyala — teman yang juga menyalakan 🎙 bisa mendengarmu', 3000);
}

function voiceOff() {
  const V = T?.voice;
  if (!V) return;
  T.voice = null;
  V.unsubs.splice(0).forEach((u) => u());
  for (const uid of [...V.peers.keys()]) closePeer(V, uid);
  V.stream.getTracks().forEach((t) => t.stop());
  T.net.remove(`rooms/${T.code}/voice/${T.net.uid}`);
  renderVoiceBtn();
}

function renderVoiceBtn() {
  const b = document.querySelector('[data-act=voice]');
  const on = !!T?.voice;
  b.classList.toggle('on', on);
  b.setAttribute('aria-label', on ? 'Matikan mikrofon' : 'Nyalakan mikrofon (obrolan suara)');
  b.querySelector('.badge').hidden = !on || !T.voice.peers.size;
  b.querySelector('.badge').textContent = on ? T.voice.peers.size : '';
}

function syncPeers(list) {
  const V = T.voice, myId = T.net.uid;
  for (const [uid, name] of Object.entries(list)) {
    if (uid === myId) continue;
    if (!(uid in V.names)) { V.names[uid] = name; UI.toast(`🎙 ${name} ikut obrolan suara`, 2000); }
    // yang uid-nya lebih kecil memulai sambungan, supaya tidak saling menawarkan
    if (!V.peers.has(uid) && myId < uid) call(V, uid);
  }
  for (const uid of [...V.peers.keys()]) if (!(uid in list)) { closePeer(V, uid); delete V.names[uid]; }
  renderVoiceBtn();
}

function makePeer(V, uid) {
  closePeer(V, uid);
  const pc = new RTCPeerConnection({ iceServers: ICE });
  V.stream.getTracks().forEach((t) => pc.addTrack(t, V.stream));
  const audio = document.createElement('audio');
  audio.autoplay = true;
  audio.setAttribute('playsinline', '');
  document.body.append(audio);
  pc.ontrack = (e) => { audio.srcObject = e.streams[0]; audio.play().catch(() => {}); };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed' && V.peers.get(uid)?.pc === pc) {
      closePeer(V, uid);
      if (T?.voice === V && T.net.uid < uid) setTimeout(() => T?.voice === V && !V.peers.has(uid) && call(V, uid), 2000);
    }
    if (T?.voice === V) renderVoiceBtn();
  };
  V.peers.set(uid, { pc, audio });
  return pc;
}

function closePeer(V, uid) {
  const p = V.peers.get(uid);
  if (!p) return;
  V.peers.delete(uid);
  p.pc.close();
  p.audio.srcObject = null;
  p.audio.remove();
}

// tanpa "trickle": tunggu kandidat jaringan terkumpul, lalu kirim penawaran/jawaban sekali saja
const gathered = (pc) => new Promise((res) => {
  if (pc.iceGatheringState === 'complete') return res();
  pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && res());
  setTimeout(res, 2500);
});

async function signal(to, type, pc) {
  await gathered(pc);
  const n = Math.random().toString(36).slice(2);
  await T.net.set(`rtc/${T.code}/${to}/${T.net.uid}`, { type, sdp: pc.localDescription.sdp, n });
}

async function call(V, uid) {
  const pc = makePeer(V, uid);
  await pc.setLocalDescription(await pc.createOffer());
  if (V.peers.get(uid)?.pc === pc) await signal(uid, 'offer', pc);
}

async function onSignal(msgs) {
  const V = T.voice;
  for (const [from, m] of Object.entries(msgs)) {
    T.net.remove(`rtc/${T.code}/${T.net.uid}/${from}`);
    if (!m?.n || V.done.has(m.n)) continue; // sudah diproses
    V.done.add(m.n);
    try {
      if (m.type === 'offer') {
        const pc = makePeer(V, from);
        await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        await signal(from, 'answer', pc);
      } else if (m.type === 'answer') {
        const pc = V.peers.get(from)?.pc;
        if (pc?.signalingState === 'have-local-offer') await pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
      }
    } catch (err) { console.warn('sambungan suara gagal', err); }
  }
  renderVoiceBtn();
}

// Lapisan jaringan: Firebase Realtime Database, atau mode uji lokal (?lokal=1) yang
// menyambungkan beberapa tab di browser yang sama lewat localStorage + BroadcastChannel.
import { FIREBASE_CONFIG } from './firebase-config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
export const isLocal = () => new URLSearchParams(location.search).has('lokal') || !FIREBASE_CONFIG.apiKey;

// API yang sama untuk keduanya:
// { uid, get(path), set(path, val), update(path, obj), push(path, val), remove(path), on(path, cb) -> unsub, dropOnDisconnect(path) }
export async function connect() {
  return isLocal() ? localNet() : firebaseNet();
}

async function firebaseNet() {
  const [{ initializeApp }, auth, db] = await Promise.all([
    import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-database.js'),
  ]);
  const app = initializeApp(FIREBASE_CONFIG);
  const a = auth.getAuth(app);
  const cred = await auth.signInAnonymously(a); // akun anonim per perangkat, tanpa login
  const d = db.getDatabase(app);
  const r = (p) => db.ref(d, p);
  return {
    uid: cred.user.uid,
    get: async (p) => (await db.get(r(p))).val(),
    set: (p, v) => db.set(r(p), v),
    update: (p, o) => db.update(r(p), o),
    push: (p, v) => db.push(r(p), v),
    remove: (p) => db.remove(r(p)),
    on: (p, cb) => db.onValue(r(p), (s) => cb(s.val())),
    dropOnDisconnect: (p) => db.onDisconnect(r(p)).remove(),
    updateOnDisconnect: (p, o) => db.onDisconnect(r(p)).update(o),
    // onDisconnect hangus setelah terpakai sekali, jadi harus dipasang ulang tiap kali tersambung lagi
    onConnected: (cb) => db.onValue(r('.info/connected'), (s) => { if (s.val()) cb(); }),
  };
}

// ---------- Mode uji lokal ----------
function localNet() {
  const KEY = 'mjonline.db';
  const ch = new BroadcastChannel('mjonline');
  const subs = new Set();
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const at = (obj, p) => p.split('/').filter(Boolean).reduce((o, k) => (o == null ? undefined : o[k]), obj);
  const write = (fn) => {
    const db = read();
    fn(db);
    localStorage.setItem(KEY, JSON.stringify(db));
    ch.postMessage(1);
    notify();
  };
  const put = (db, p, v) => {
    const ks = p.split('/').filter(Boolean);
    let o = db;
    for (const k of ks.slice(0, -1)) o = o[k] || (o[k] = {});
    if (v === null || v === undefined) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = JSON.parse(JSON.stringify(v));
  };
  const notify = () => { for (const s of subs) s(read()); }; // baca ulang tiap pelanggan: penulisan bersarang bisa terjadi di tengah
  ch.onmessage = notify;
  // ?p=a / ?p=b membuat beberapa "pemain" berbeda di satu browser (untuk uji)
  const ukey = 'mjonline.uid' + (new URLSearchParams(location.search).get('p') || '');
  let uid = sessionStorage.getItem(ukey);
  if (!uid) { uid = 'u' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem(ukey, uid); }
  return {
    uid,
    get: async (p) => at(read(), p) ?? null,
    set: async (p, v) => write((db) => put(db, p, v)),
    update: async (p, o) => write((db) => { for (const [k, v] of Object.entries(o)) put(db, p + '/' + k, v); }),
    push: async (p, v) => write((db) => put(db, p + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), v)),
    remove: async (p) => write((db) => put(db, p, null)),
    on: (p, cb) => {
      let last;
      const s = (db) => { const v = JSON.stringify(at(db, p) ?? null); if (v !== last) { last = v; cb(JSON.parse(v)); } };
      subs.add(s);
      s(read());
      return () => subs.delete(s);
    },
    dropOnDisconnect: () => {},
    onConnected: (cb) => { cb(); return () => {}; },
    updateOnDisconnect: (p, o) => window.addEventListener('pagehide', () => write((db) => { for (const [k, v] of Object.entries(o)) put(db, p + '/' + k, v); })),
  };
}

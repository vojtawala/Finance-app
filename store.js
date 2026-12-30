// Ukládání do IndexedDB v telefonu.
let db;
const open = () => db ? Promise.resolve(db) : new Promise((res, rej) => {
  const r = indexedDB.open('rozpocet', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => res(db = r.result);
  r.onerror = () => rej(r.error);
});
async function run(mode, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const tx = d.transaction('kv', mode), req = fn(tx.objectStore('kv'));
    tx.oncomplete = () => res(req.result);
    tx.onerror = tx.onabort = () => rej(tx.error);
  });
}
export const load = () => run('readonly', s => s.get('state'));
export const save = state => run('readwrite', s => s.put(state, 'state'));

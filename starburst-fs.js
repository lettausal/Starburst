// starburst-fs.js — Quiet native storage for DrawBurst, WriteBurst, BoothBurst & FileBurst
window.StarburstFS = (() => {
  const DB_NAME = 'StarburstNativeFS';
  const STORE = 'files';

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function save({ name, folder = 'general', type = 'text/plain', data, app = 'hub' }) {
    const db = await openDB();
    const record = {
      id: 'f_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      name: name || 'untitled',
      folder, // 'art' | 'writing' | 'photos' | 'videos'
      type,
      data,   // dataURL or text string
      app,
      updatedAt: Date.now()
    };
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function list(folder = null) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => {
        let items = req.result || [];
        if (folder && folder !== 'all') items = items.filter(x => x.folder === folder);
        items.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function remove(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  return { save, list, remove };
})();
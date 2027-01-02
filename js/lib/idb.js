// Tiny IndexedDB key-value wrapper. One database, one object store ('kv').
// Used for large data: the 3MB player cache and CSV ranking profiles.

const DB_NAME = 'ffcc';
const DB_VERSION = 1;
const STORE = 'kv';

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => { dbPromise = null; };
      db.onversionchange = () => { db.close(); dbPromise = null; }; // lets another window delete or upgrade it
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

// iOS closes the databases of apps in the background: try once more on a new connection.
async function withDb(work) {
  try {
    return await work(await openDb());
  } catch {
    dbPromise = null;
    return work(await openDb());
  }
}

// { strict: true }: a failed read throws instead of looking like "nothing saved", so a caller can avoid overwriting what it could not read.
export async function idbGet(key, { strict = false } = {}) {
  try {
    return await withDb((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    }));
  } catch (e) {
    if (strict) throw e instanceof Error ? e : new Error('read failed');
    return null;
  }
}

export async function idbSet(key, value) {
  try {
    return await withDb((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = tx.onabort = () => reject(tx.error); // a full disk only aborts
    }));
  } catch {
    return false;
  }
}

export async function idbDelete(key) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return false;
  }
}

// The keys that begin with this text; none when the database cannot be read.
export async function idbKeys(prefix) {
  try {
    return await withDb((db) => new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAllKeys(IDBKeyRange.bound(prefix, `${prefix}\uffff`));
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    }));
  } catch {
    return [];
  }
}

// Wipe the entire IndexedDB database — used by "Clear all data".
export async function idbClearAll() {
  try {
    if (dbPromise) {
      const db = await dbPromise;
      db.close();
    }
    dbPromise = null;
    return await new Promise((resolve) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
      req.onblocked = () => resolve(false);
    });
  } catch {
    return false;
  }
}

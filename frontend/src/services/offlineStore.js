const DB_NAME = "swami-nilaya-offline";
const DB_VERSION = 2;
const STORE_NAME = "documents";
const VAULT_CACHE_STORE = "vaultCache";
const THUMB_STORE = "thumbnails";

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(VAULT_CACHE_STORE)) {
        db.createObjectStore(VAULT_CACHE_STORE, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(THUMB_STORE)) {
        db.createObjectStore(THUMB_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveDocumentOffline(docMeta, blob) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put({
      id: docMeta.id,
      original_filename: docMeta.original_filename,
      mime_type: docMeta.mime_type,
      file_size: docMeta.file_size,
      visibility: docMeta.visibility,
      saved_at: new Date().toISOString(),
      blob,
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflineDocuments() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function getOfflineDocument(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function removeOfflineDocument(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCachedVaultBootstrap(userKey) {
  if (!userKey) return null;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VAULT_CACHE_STORE, "readonly");
    const req = tx.objectStore(VAULT_CACHE_STORE).get(userKey);
    req.onsuccess = () => resolve(req.result?.data || null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCachedVaultBootstrap(userKey, data) {
  if (!userKey || !data) return;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VAULT_CACHE_STORE, "readwrite");
    tx.objectStore(VAULT_CACHE_STORE).put({
      key: userKey,
      updated_at: Date.now(),
      data,
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCachedThumbnail(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(THUMB_STORE, "readonly");
    const req = tx.objectStore(THUMB_STORE).get(id);
    req.onsuccess = () => resolve(req.result?.blob || null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCachedThumbnail(id, blob) {
  if (!id || !blob) return;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(THUMB_STORE, "readwrite");
    tx.objectStore(THUMB_STORE).put({
      id,
      updated_at: Date.now(),
      blob,
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

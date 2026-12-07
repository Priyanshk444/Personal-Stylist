const DB_NAME = "WardrobeDB";
const DB_VERSION = 1;
const STORE_NAME = "items";

/**
 * Generates a unique ID for a garment record.
 * @returns {string}
 */
function generateId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `item-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Normalizes a garment object with required fields and defaults.
 * @param {Partial<Record<string, unknown>>} raw
 * @returns {Record<string, unknown>}
 */
export function normalizeGarment(raw) {
  return {
    id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : generateId(),
    name: String(raw.name ?? "").trim(),
    cat: String(raw.cat ?? "top").toLowerCase(),
    color: String(raw.color ?? "").trim(),
    colorRole: String(raw.colorRole ?? "neutral").toLowerCase(),
    fit: String(raw.fit ?? "regular").toLowerCase(),
    texture: String(raw.texture ?? "").trim(),
    description: String(raw.description ?? "").trim(),
    warmth: Math.min(5, Math.max(1, Number(raw.warmth) || 3)),
    formality: Math.min(5, Math.max(1, Number(raw.formality) || 3)),
    rainSafe: Boolean(raw.rainSafe),
    wearCount: Number.isFinite(Number(raw.wearCount)) ? Math.max(0, Number(raw.wearCount)) : 0,
    lastWorn: raw.lastWorn ?? null,
    imageBase64: typeof raw.imageBase64 === "string" ? raw.imageBase64 : ""
  };
}

/**
 * Opens (and initializes if needed) the WardrobeDB IndexedDB database.
 * @returns {Promise<IDBDatabase>}
 */
export function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("cat", "cat", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Failed to open WardrobeDB"));
  });
}

/**
 * Runs an IndexedDB transaction helper and resolves with the request result.
 * @template T
 * @param {IDBTransactionMode} mode
 * @param {(store: IDBObjectStore) => IDBRequest<T>} operation
 * @returns {Promise<T>}
 */
async function withStore(mode, operation) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const store = tx.objectStore(STORE_NAME);
    let request;
    try {
      request = operation(store);
    } catch (err) {
      db.close();
      reject(err);
      return;
    }

    tx.oncomplete = () => {
      db.close();
      resolve(request ? request.result : undefined);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("IndexedDB transaction failed"));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error("IndexedDB transaction aborted"));
    };
  });
}

/**
 * Retrieves all garments from IndexedDB.
 * @returns {Promise<Array<Record<string, unknown>>>}
 */
export async function getAllItems() {
  const items = await withStore("readonly", (store) => store.getAll());
  return Array.isArray(items) ? items : [];
}

/**
 * Adds a garment to IndexedDB after normalizing defaults.
 * @param {Record<string, unknown>} item
 * @returns {Promise<Record<string, unknown>>}
 */
export async function addItem(item) {
  const normalized = normalizeGarment(item);
  await withStore("readwrite", (store) => store.put(normalized));
  return normalized;
}

/**
 * Deletes a garment from IndexedDB by id.
 * @param {string} id
 * @returns {Promise<void>}
 */
export async function deleteItem(id) {
  await withStore("readwrite", (store) => store.delete(id));
}

/**
 * Replaces all stored garments in IndexedDB with the provided array.
 * @param {Array<Record<string, unknown>>} items
 * @returns {Promise<Array<Record<string, unknown>>>}
 */
export async function clearAndImportItems(items) {
  const normalizedItems = items.map((entry) => normalizeGarment(entry));
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    store.clear();
    for (const item of normalizedItems) {
      store.put(item);
    }

    tx.oncomplete = () => {
      db.close();
      resolve(normalizedItems);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("Failed to import wardrobe items"));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error("Import transaction aborted"));
    };
  });
}

/**
 * Resizes an image File on an offscreen HTML canvas to maxWidth (default 600px)
 * and exports it as a JPEG base64 data URL at the specified quality (default 0.75).
 * @param {File} file
 * @param {number} [maxWidth=600]
 * @param {number} [quality=0.75]
 * @returns {Promise<string>}
 */
export function compressImage(file, maxWidth = 600, quality = 0.75) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error("No image file provided"));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetWidth = Math.max(1, Math.round(img.width * scale));
        const targetHeight = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement("canvas");
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("Could not acquire 2D canvas context");
        }

        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Failed to decode selected image"));
    };

    img.src = objectUrl;
  });
}

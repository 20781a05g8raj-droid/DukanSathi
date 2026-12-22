import type {
  BillDTO,
  LocalCustomerRecord,
  LocalUdhaarEntryRecord,
  ProductDTO,
  ShopDTO,
  SyncPushOperationDTO,
  UserDTO,
} from './api';

const DB_NAME = 'dukaansathi_offline_v1';
const DB_VERSION = 1;
const AUTH_LOCAL_KEY = 'ds_cached_auth_v1';

export interface CachedAuthSession {
  user: UserDTO;
  shop: ShopDTO | null;
  savedAt: string;
}

export interface QueuedSyncItem extends SyncPushOperationDTO {
  shopId: number;
  seq: number;
  lastError?: string;
}

export interface ShopOfflineSnapshot {
  products: ProductDTO[];
  customers: LocalCustomerRecord[];
  udhaarEntries: LocalUdhaarEntryRecord[];
  bills: BillDTO[];
  lastSyncedAt: string | null;
}

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openOfflineDb(): Promise<IDBDatabase> {
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('products')) {
        const s = db.createObjectStore('products', { keyPath: 'id' });
        s.createIndex('by_shop', 'shopId', { unique: false });
      }
      if (!db.objectStoreNames.contains('customers')) {
        const s = db.createObjectStore('customers', { keyPath: 'id' });
        s.createIndex('by_shop', 'shopId', { unique: false });
      }
      if (!db.objectStoreNames.contains('udhaar_entries')) {
        const s = db.createObjectStore('udhaar_entries', { keyPath: 'id' });
        s.createIndex('by_shop', 'shopId', { unique: false });
      }
      if (!db.objectStoreNames.contains('bills')) {
        const s = db.createObjectStore('bills', { keyPath: 'id' });
        s.createIndex('by_shop', 'shopId', { unique: false });
      }
      if (!db.objectStoreNames.contains('sync_queue')) {
        const s = db.createObjectStore('sync_queue', { keyPath: 'clientUuid' });
        s.createIndex('by_shop', 'shopId', { unique: false });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        cachedDbPromise = null;
      };
      db.onclose = () => {
        cachedDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedDbPromise = null;
      reject(req.error ?? new Error('Failed to open IndexedDB'));
    };
  });
  return cachedDbPromise;
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

async function getAllByShop<T>(storeName: string, shopId: number): Promise<T[]> {
  if (!hasIndexedDb()) return [];
  const db = await openOfflineDb();
  const tx = db.transaction(storeName, 'readonly');
  const index = tx.objectStore(storeName).index('by_shop');
  return (await reqPromise(index.getAll(shopId))) as T[];
}

async function replaceShopStoreRows<T extends { shopId?: number }>(
  storeName: string,
  shopId: number,
  rows: T[]
): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  const index = store.index('by_shop');
  const existingKeys = await reqPromise(index.getAllKeys(shopId));
  for (const key of existingKeys) {
    store.delete(key);
  }
  for (const row of rows) {
    store.put({ ...row, shopId });
  }
  await txDone(tx);
}

export async function getMetaValue<T>(key: string): Promise<T | null> {
  if (!hasIndexedDb()) return null;
  const db = await openOfflineDb();
  const tx = db.transaction('meta', 'readonly');
  const row = (await reqPromise(tx.objectStore('meta').get(key))) as { key: string; value: T } | undefined;
  return row ? row.value : null;
}

export async function setMetaValue<T>(key: string, value: T): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ key, value });
  await txDone(tx);
}

export function getCachedAuthSessionSync(): CachedAuthSession | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(AUTH_LOCAL_KEY);
      if (raw) return JSON.parse(raw) as CachedAuthSession;
    }
  } catch {
    // ignore parse failure
  }
  return null;
}

export async function saveCachedAuthSession(session: CachedAuthSession): Promise<void> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(AUTH_LOCAL_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage quota errors
  }
  await setMetaValue('auth_session', session).catch(() => {});
}

export async function getCachedAuthSession(): Promise<CachedAuthSession | null> {
  const fromLocal = getCachedAuthSessionSync();
  if (fromLocal) return fromLocal;
  return getMetaValue<CachedAuthSession>('auth_session').catch(() => null);
}

export async function clearCachedAuthSession(): Promise<void> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(AUTH_LOCAL_KEY);
    }
  } catch {
    // ignore
  }
  if (hasIndexedDb()) {
    const db = await openOfflineDb();
    const tx = db.transaction('meta', 'readwrite');
    tx.objectStore('meta').delete('auth_session');
    await txDone(tx);
  }
}

export async function readShopOfflineSnapshot(shopId: number): Promise<ShopOfflineSnapshot> {
  const [products, customers, udhaarEntries, bills, lastSyncedAt] = await Promise.all([
    getAllByShop<ProductDTO>('products', shopId),
    getAllByShop<LocalCustomerRecord>('customers', shopId),
    getAllByShop<LocalUdhaarEntryRecord>('udhaar_entries', shopId),
    getAllByShop<BillDTO>('bills', shopId),
    getMetaValue<string>(`last_synced_at_${shopId}`),
  ]);

  products.sort((a, b) => a.name.localeCompare(b.name));
  const activeProducts = products.filter((p) => p.isActive !== false);
  bills.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id));
  udhaarEntries.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id));

  return { products: activeProducts, customers, udhaarEntries, bills, lastSyncedAt };
}

export async function saveShopOfflineSnapshot(shopId: number, snapshot: ShopOfflineSnapshot): Promise<void> {
  await Promise.all([
    replaceShopStoreRows('products', shopId, snapshot.products),
    replaceShopStoreRows('customers', shopId, snapshot.customers),
    replaceShopStoreRows('udhaar_entries', shopId, snapshot.udhaarEntries),
    replaceShopStoreRows('bills', shopId, snapshot.bills),
    snapshot.lastSyncedAt ? setMetaValue(`last_synced_at_${shopId}`, snapshot.lastSyncedAt) : Promise.resolve(),
  ]);
}

export async function upsertLocalProduct(shopId: number, product: ProductDTO): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  const tx = db.transaction('products', 'readwrite');
  tx.objectStore('products').put({ ...product, shopId });
  await txDone(tx);
}

export async function deleteLocalProduct(productId: number): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  const tx = db.transaction('products', 'readwrite');
  tx.objectStore('products').delete(productId);
  await txDone(tx);
}

export async function upsertLocalCustomer(shopId: number, customer: LocalCustomerRecord): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  const tx = db.transaction('customers', 'readwrite');
  tx.objectStore('customers').put({ ...customer, shopId });
  await txDone(tx);
}

export async function upsertLocalUdhaarEntry(shopId: number, entry: LocalUdhaarEntryRecord): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  const tx = db.transaction('udhaar_entries', 'readwrite');
  tx.objectStore('udhaar_entries').put({ ...entry, shopId });
  await txDone(tx);
}

export async function upsertLocalBill(shopId: number, bill: BillDTO): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  const tx = db.transaction('bills', 'readwrite');
  tx.objectStore('bills').put({ ...bill, shopId });
  await txDone(tx);
}

export async function getSyncQueue(shopId: number): Promise<QueuedSyncItem[]> {
  const rows = await getAllByShop<QueuedSyncItem>('sync_queue', shopId);
  return rows.sort((a, b) => a.seq - b.seq);
}

export async function enqueueSyncItem(item: QueuedSyncItem): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  const tx = db.transaction('sync_queue', 'readwrite');
  tx.objectStore('sync_queue').put(item);
  await txDone(tx);
}

export async function removeSyncItems(clientUuids: string[]): Promise<void> {
  if (!hasIndexedDb() || clientUuids.length === 0) return;
  const db = await openOfflineDb();
  const tx = db.transaction('sync_queue', 'readwrite');
  const store = tx.objectStore('sync_queue');
  for (const id of clientUuids) {
    store.delete(id);
  }
  await txDone(tx);
}

export async function markSyncItemError(clientUuid: string, lastError: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  const tx = db.transaction('sync_queue', 'readwrite');
  const store = tx.objectStore('sync_queue');
  const item = (await reqPromise(store.get(clientUuid))) as QueuedSyncItem | undefined;
  if (item) {
    store.put({ ...item, lastError });
  }
  await txDone(tx);
}

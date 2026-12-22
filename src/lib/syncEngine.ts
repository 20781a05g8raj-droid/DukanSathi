import { useEffect, useState } from 'react';
import {
  api,
  type BillDTO,
  type LocalCustomerRecord,
  type LocalUdhaarEntryRecord,
  type ProductDTO,
  type ShopDTO,
} from './api';
import {
  generateProductSku,
  isValidNepaliMobile,
  normalizeNepaliMobile,
  normalizeSku,
  type BillRecordType,
  type PaymentType,
  type ProductUnit,
} from './businessRules';
import {
  allocateJamaToBills,
  computeLineAmountPaisa,
  computeLineProfitPaisa,
  rupeesToPaisa,
} from './money';
import {
  deleteLocalProduct,
  enqueueSyncItem,
  getSyncQueue,
  markSyncItemError,
  readShopOfflineSnapshot,
  removeSyncItems,
  saveCachedAuthSession,
  saveShopOfflineSnapshot,
  upsertLocalBill,
  upsertLocalCustomer,
  upsertLocalProduct,
  upsertLocalUdhaarEntry,
  type QueuedSyncItem,
  type ShopOfflineSnapshot,
} from './offlineDb';
import { getNptDateString } from './timezone';
import { getCurrentCloudUser } from './supabase';
import { pushShopWorkspaceToCloud } from './cloudSync';
import {
  pullCloudShopSnapshot,
  pushCloudSyncOperations,
} from './cloudBackend';
import { buildDemoShopSnapshot, DEMO_SHOP_ID } from './demoSeed';

export interface SyncStatusState {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
}

type Listener = () => void;

let seqCounter = 0;
function nextSeq(): number {
  seqCounter = (seqCounter + 1) % 1000;
  return Date.now() * 1000 + seqCounter;
}

let tempIdCounter = 0;
function nextTempNegativeId(): number {
  tempIdCounter = (tempIdCounter + 1) % 1000;
  return -(Date.now() * 1000 + tempIdCounter);
}

export function generateClientUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ds-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

class OfflineSyncManager {
  private shopId: number | null = null;
  private activeShopMeta: ShopDTO | null = null;
  private cloudContext: { shopDocId: string; ownerUid: string } | null = null;
  private isDemoMode = false;
  private snapshot: ShopOfflineSnapshot = {
    products: [],
    customers: [],
    udhaarEntries: [],
    bills: [],
    lastSyncedAt: null,
  };
  private productUuidByLocalId = new Map<number, string>();
  private syncStatus: SyncStatusState = {
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    isSyncing: false,
    pendingCount: 0,
    lastSyncedAt: null,
    lastSyncError: null,
  };
  private listeners = new Set<Listener>();
  private activeSyncPromise: Promise<void> | null = null;
  private listenersAttached = false;
  private retryTimer: number | null = null;

  constructor() {
    this.attachBrowserListeners();
  }

  private emit() {
    for (const l of this.listeners) l();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getStatus(): SyncStatusState {
    return this.syncStatus;
  }

  getSnapshot(): ShopOfflineSnapshot {
    return this.snapshot;
  }

  getCloudContext(): { shopDocId: string; ownerUid: string } | null {
    return this.cloudContext;
  }

  isLocalDemoMode(): boolean {
    return this.isDemoMode;
  }

  setCloudContext(ctx: { shopDocId: string; ownerUid: string } | null) {
    this.cloudContext = ctx;
  }

  setActiveShopMeta(shop: ShopDTO | null) {
    this.activeShopMeta = shop;
  }

  async updateLocalProductDirect(updated: ProductDTO) {
    if (!this.shopId) return;
    this.snapshot = {
      ...this.snapshot,
      products: this.snapshot.products
        .map((p) => (p.id === updated.id ? updated : p))
        .filter((p) => p.isActive !== false)
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
    if (updated.isActive === false) {
      await deleteLocalProduct(updated.id);
    } else {
      await upsertLocalProduct(this.shopId, updated);
    }
    this.emit();
  }

  async removePendingProductOffline(productId: number) {
    if (!this.shopId) return;
    const shopId = this.shopId;
    this.snapshot = {
      ...this.snapshot,
      products: this.snapshot.products.filter((p) => p.id !== productId),
    };
    const pendingUuid = this.productUuidByLocalId.get(productId);
    const queue = await getSyncQueue(shopId);
    const toRemove = queue
      .filter((item) => {
        if (item.opType === 'product_create') {
          return (
            item.payload.tempLocalId === productId ||
            (Boolean(pendingUuid) && item.clientUuid === pendingUuid)
          );
        }
        if (item.opType === 'purchase_create') {
          return (
            item.payload.productId === productId ||
            (Boolean(pendingUuid) && item.payload.productClientUuid === pendingUuid)
          );
        }
        return false;
      })
      .map((item) => item.clientUuid);
    await Promise.all([
      deleteLocalProduct(productId),
      toRemove.length > 0 ? removeSyncItems(toRemove) : Promise.resolve(),
    ]);
    this.productUuidByLocalId.delete(productId);
    await this.refreshPendingCount();
    this.emit();
  }

  async updateLocalBillDirect(updated: BillDTO) {
    if (!this.shopId) return;
    this.snapshot = {
      ...this.snapshot,
      bills: this.snapshot.bills.map((b) => (b.id === updated.id ? updated : b)),
    };
    await upsertLocalBill(this.shopId, updated);
    this.emit();
  }

  private attachBrowserListeners() {
    if (typeof window === 'undefined' || this.listenersAttached) return;
    this.listenersAttached = true;

    const handleOnline = () => {
      this.syncStatus = { ...this.syncStatus, isOnline: true };
      this.emit();
      void this.syncNow();
    };
    const handleOffline = () => {
      this.syncStatus = { ...this.syncStatus, isOnline: false };
      this.emit();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void this.syncNow();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    this.retryTimer = window.setInterval(() => {
      if (navigator.onLine && this.shopId && this.syncStatus.pendingCount > 0) {
        void this.syncNow();
      }
    }, 12000);
  }

  async initShop(
    shopId: number,
    options?: { cloudContext?: { shopDocId: string; ownerUid: string } | null; demoMode?: boolean }
  ): Promise<ShopOfflineSnapshot> {
    this.shopId = shopId;
    this.cloudContext = options?.cloudContext ?? null;
    this.isDemoMode = Boolean(options?.demoMode) || shopId === DEMO_SHOP_ID;
    this.productUuidByLocalId.clear();

    let [localSnap, queue] = await Promise.all([
      readShopOfflineSnapshot(shopId),
      getSyncQueue(shopId),
    ]);

    if (this.isDemoMode && localSnap.products.length === 0 && localSnap.bills.length === 0) {
      localSnap = buildDemoShopSnapshot();
      await saveShopOfflineSnapshot(shopId, localSnap);
    }

    for (const q of queue) {
      if (q.opType === 'product_create' && typeof q.payload.tempLocalId === 'number') {
        this.productUuidByLocalId.set(q.payload.tempLocalId, q.clientUuid);
      }
    }

    this.snapshot = localSnap;
    this.syncStatus = {
      ...this.syncStatus,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      pendingCount: this.isDemoMode ? 0 : queue.length,
      lastSyncedAt: localSnap.lastSyncedAt,
    };
    this.emit();

    if (!this.isDemoMode && (typeof navigator === 'undefined' || navigator.onLine)) {
      // Stale-while-revalidate: return cached snapshot immediately and sync in background
      void this.syncNow();
    }

    return this.snapshot;
  }

  clearShop() {
    this.shopId = null;
    this.activeShopMeta = null;
    this.cloudContext = null;
    this.isDemoMode = false;
    this.productUuidByLocalId.clear();
    this.snapshot = {
      products: [],
      customers: [],
      udhaarEntries: [],
      bills: [],
      lastSyncedAt: null,
    };
    this.syncStatus = {
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      isSyncing: false,
      pendingCount: 0,
      lastSyncedAt: null,
      lastSyncError: null,
    };
    this.emit();
  }

  async refreshPendingCount(): Promise<number> {
    if (!this.shopId || this.isDemoMode) {
      this.syncStatus = { ...this.syncStatus, pendingCount: 0 };
      this.emit();
      return 0;
    }
    const queue = await getSyncQueue(this.shopId);
    this.syncStatus = { ...this.syncStatus, pendingCount: queue.length };
    this.emit();
    return queue.length;
  }

  async syncNow(): Promise<void> {
    if (!this.shopId) return;
    if (this.isDemoMode) {
      this.syncStatus = {
        ...this.syncStatus,
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
        isSyncing: false,
        pendingCount: 0,
        lastSyncedAt: new Date().toISOString(),
        lastSyncError: null,
      };
      this.emit();
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.syncStatus = { ...this.syncStatus, isOnline: false };
      this.emit();
      return;
    }
    if (this.activeSyncPromise) {
      return this.activeSyncPromise;
    }

    const targetShopId = this.shopId;
    const cloudCtx = this.cloudContext;
    this.activeSyncPromise = (async () => {
      this.syncStatus = { ...this.syncStatus, isSyncing: true, lastSyncError: null };
      this.emit();

      try {
        if (cloudCtx) {
          // Pure Supabase PostgreSQL mode (works standalone on Vercel!)
          for (let pass = 0; pass < 4; pass++) {
            const queue = await getSyncQueue(targetShopId);
            if (queue.length === 0) break;
            const results = await pushCloudSyncOperations({
              shopDocId: cloudCtx.shopDocId,
              ownerUid: cloudCtx.ownerUid,
              localShopId: targetShopId,
              items: queue.map((q) => ({
                clientUuid: q.clientUuid,
                opType: q.opType,
                createdAt: q.createdAt,
                nptDate: q.nptDate,
                payload: q.payload,
              })),
              currentSnapshot: this.snapshot,
            });
            const acked: string[] = [];
            for (const res of results) {
              if (res.status === 'synced' || res.status === 'already_synced') {
                acked.push(res.clientUuid);
              } else if (res.error) {
                await markSyncItemError(res.clientUuid, res.error);
              }
            }
            if (acked.length > 0) {
              await removeSyncItems(acked);
            } else {
              break;
            }
          }

          const remaining = await getSyncQueue(targetShopId);
          if (remaining.length === 0) {
            const pulled = await pullCloudShopSnapshot({
              shopDocId: cloudCtx.shopDocId,
              ownerUid: cloudCtx.ownerUid,
              localShopId: targetShopId,
              existingBills: this.snapshot.bills,
            });
            await saveShopOfflineSnapshot(targetShopId, pulled.snapshot);
            if (this.shopId === targetShopId) {
              this.snapshot = pulled.snapshot;
              this.productUuidByLocalId.clear();
            }
          }

          const finalQueue = await getSyncQueue(targetShopId);
          this.syncStatus = {
            isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
            isSyncing: false,
            pendingCount: finalQueue.length,
            lastSyncedAt: this.snapshot.lastSyncedAt,
            lastSyncError: null,
          };
          this.emit();
          return;
        }

        // Loop until all pending queued items created prior/during sync are pushed
        for (let pass = 0; pass < 4; pass++) {
          const queue = await getSyncQueue(targetShopId);
          if (queue.length === 0) break;

          const pushRes = await api.syncPush(
            queue.map((q) => ({
              clientUuid: q.clientUuid,
              opType: q.opType,
              createdAt: q.createdAt,
              nptDate: q.nptDate,
              payload: q.payload,
            }))
          );

          const ackedUuids: string[] = [];
          for (const res of pushRes.results) {
            if (res.status === 'synced' || res.status === 'already_synced') {
              ackedUuids.push(res.clientUuid);
            } else if (res.error) {
              await markSyncItemError(res.clientUuid, res.error);
            }
          }

          if (ackedUuids.length > 0) {
            await removeSyncItems(ackedUuids);
          } else {
            break;
          }
        }

        const remainingQueue = await getSyncQueue(targetShopId);
        // Only overwrite local snapshot cleanly from server pull when queue is empty
        // so uncommitted optimistic local writes are never clobbered mid-batch
        if (remainingQueue.length === 0) {
          const pulled = await api.syncPull();
          const newSnap: ShopOfflineSnapshot = {
            products: pulled.products,
            customers: pulled.customers.map((c) => ({
              id: c.id,
              shopId: targetShopId,
              name: c.name,
              mobile: c.mobile,
              createdAt: c.created_at,
            })),
            udhaarEntries: pulled.udhaarEntries,
            bills: pulled.bills,
            lastSyncedAt: pulled.syncedAt,
          };
          await saveShopOfflineSnapshot(targetShopId, newSnap);

          if (this.shopId === targetShopId) {
            this.snapshot = newSnap;
            this.productUuidByLocalId.clear();
          }

          // Refresh cached shop metadata cleanly
          await saveCachedAuthSession({
            user: (await api.getSession().catch(() => null))?.user ?? {
              id: 0,
              shopId: targetShopId,
              name: '',
              mobile: '',
              role: 'owner',
            },
            shop: pulled.shop,
            savedAt: pulled.syncedAt,
          }).catch(() => {});
        }

        const finalQueue = await getSyncQueue(targetShopId);
        this.syncStatus = {
          isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
          isSyncing: false,
          pendingCount: finalQueue.length,
          lastSyncedAt: this.snapshot.lastSyncedAt,
          lastSyncError: null,
        };
        this.emit();

        if (
          finalQueue.length === 0 &&
          typeof window !== 'undefined' &&
          navigator.onLine &&
          this.activeShopMeta &&
          this.shopId === targetShopId
        ) {
          const currentUser = await getCurrentCloudUser();
          if (currentUser?.emailVerified) {
            void pushShopWorkspaceToCloud({
              user: currentUser,
              shop: this.activeShopMeta,
              snapshot: this.snapshot,
            }).catch((err) => console.warn('Cloud mirror deferred:', err));
          }
        }
      } catch (err) {
        const isNetOffline = typeof navigator !== 'undefined' && !navigator.onLine;
        const msg = err instanceof Error ? err.message : 'Sync pending';
        this.syncStatus = {
          ...this.syncStatus,
          isOnline: !isNetOffline,
          isSyncing: false,
          lastSyncError: isNetOffline ? null : msg,
        };
        this.emit();
      } finally {
        this.activeSyncPromise = null;
      }
    })();

    return this.activeSyncPromise;
  }

  // ==================== OFFLINE-FIRST MUTATIONS ====================

  async createBillOfflineFirst(params: {
    items: Array<{ productId: number; qty: number; ratePaisa?: number }>;
    paymentType: PaymentType;
    recordType?: BillRecordType;
    customerName?: string;
    customerMobile?: string;
    paidPaisa?: number;
    paidPaymentType?: Exclude<PaymentType, 'Udhaar'>;
  }): Promise<BillDTO> {
    if (!this.shopId) throw new Error('No active shop.');
    const shopId = this.shopId;
    const now = new Date();
    const nowIso = now.toISOString();
    const todayNpt = getNptDateString(now);

    const customerName = (params.customerName || '').trim();
    const rawMobile = (params.customerMobile || '').trim();
    const customerMobile = rawMobile ? normalizeNepaliMobile(rawMobile) : '';

    if (params.paymentType === 'Udhaar') {
      if (!customerName || !isValidNepaliMobile(customerMobile)) {
        throw new Error('Customer name and 10-digit mobile are required for Udhaar.');
      }
    } else if (customerMobile && !isValidNepaliMobile(customerMobile)) {
      throw new Error('Customer mobile number must be 10 digits.');
    }

    // Validate & compute line totals from local products snapshot
    const prodMap = new Map(this.snapshot.products.map((p) => [p.id, p]));
    const merged = new Map<number, { prod: ProductDTO; qty: number; ratePaisa?: number }>();
    for (const it of params.items) {
      const prod = prodMap.get(it.productId);
      if (!prod || !prod.isActive) throw new Error('Selected product is unavailable.');
      if (!Number.isFinite(it.qty) || it.qty <= 0) throw new Error('Invalid quantity.');
      if (it.ratePaisa !== undefined && (!Number.isInteger(it.ratePaisa) || it.ratePaisa < 0)) {
        throw new Error('Price must be zero or a valid positive amount.');
      }
      const prev = merged.get(it.productId);
      const nextQty = Number(((prev?.qty ?? 0) + it.qty).toFixed(3));
      if (nextQty > prod.stock + 1e-9) {
        throw new Error(`Only ${prod.stock} ${prod.unit} available for ${prod.name}.`);
      }
      merged.set(it.productId, {
        prod,
        qty: nextQty,
        ratePaisa: it.ratePaisa ?? prev?.ratePaisa,
      });
    }
    if (merged.size === 0) throw new Error('Add at least one item.');

    const billUuid = generateClientUuid();
    const localBillId = nextTempNegativeId();
    const todayBillsCount = this.snapshot.bills.filter((b) => b.nptDate === todayNpt).length;
    const tempBillNo = `${todayNpt.replace(/-/g, '')}-L${String(todayBillsCount + 1).padStart(2, '0')}`;

    let totalPaisa = 0;
    let profitPaisa = 0;
    const updatedProducts = [...this.snapshot.products];
    const billItems = Array.from(merged.values()).map(({ prod, qty, ratePaisa }, idx) => {
      const effectiveRatePaisa = ratePaisa ?? prod.sellPricePaisa;
      const amountPaisa = computeLineAmountPaisa(qty, effectiveRatePaisa);
      const lineProfitPaisa = computeLineProfitPaisa(qty, effectiveRatePaisa, prod.costPricePaisa);
      totalPaisa += amountPaisa;
      profitPaisa += lineProfitPaisa;

      const pIdx = updatedProducts.findIndex((p) => p.id === prod.id);
      if (pIdx >= 0) {
        const nextStock = Math.max(0, Number((updatedProducts[pIdx].stock - qty).toFixed(3)));
        updatedProducts[pIdx] = {
          ...updatedProducts[pIdx],
          stock: nextStock,
          isLowStock: nextStock <= updatedProducts[pIdx].lowStockLimit,
          updatedAt: nowIso,
        };
      }

      return {
        id: localBillId - idx - 1,
        productId: prod.id,
        productName: prod.name,
        unit: prod.unit,
        qty,
        ratePaisa: effectiveRatePaisa,
        costRatePaisa: prod.costPricePaisa,
        amountPaisa,
        profitPaisa: lineProfitPaisa,
      };
    });

    // Upsert local customer if mobile provided
    let customerId: number | null = null;
    const nextCustomers = [...this.snapshot.customers];
    let updatedCustomer: LocalCustomerRecord | null = null;

    if (customerMobile) {
      const existingIdx = nextCustomers.findIndex((c) => c.mobile === customerMobile);
      if (existingIdx >= 0) {
        customerId = nextCustomers[existingIdx].id;
        if (customerName && customerName !== nextCustomers[existingIdx].name) {
          nextCustomers[existingIdx] = { ...nextCustomers[existingIdx], name: customerName };
        }
        updatedCustomer = nextCustomers[existingIdx];
      } else {
        customerId = nextTempNegativeId();
        updatedCustomer = {
          id: customerId,
          shopId,
          name: customerName || customerMobile,
          mobile: customerMobile,
          createdAt: nowIso,
        };
        nextCustomers.push(updatedCustomer);
      }
    }

    const recordType: BillRecordType = params.recordType === 'record' ? 'record' : 'bill';
    const paidPaymentType: Exclude<PaymentType, 'Udhaar'> =
      params.paidPaymentType === 'eSewa' || params.paidPaymentType === 'Khalti'
        ? params.paidPaymentType
        : params.paymentType === 'eSewa' || params.paymentType === 'Khalti'
          ? params.paymentType
          : 'Cash';
    const rawPaidNow =
      typeof params.paidPaisa === 'number' && Number.isFinite(params.paidPaisa)
        ? Math.round(params.paidPaisa)
        : 0;
    if (params.paymentType === 'Udhaar' && (rawPaidNow < 0 || rawPaidNow > totalPaisa)) {
      throw new Error('Paid amount must be between 0 and the bill total.');
    }
    const billPaidPaisa = params.paymentType === 'Udhaar' ? rawPaidNow : totalPaisa;
    const billDuePaisa = Math.max(0, totalPaisa - billPaidPaisa);

    const newBill: BillDTO = {
      id: localBillId,
      shopId,
      billNo: tempBillNo,
      nptDate: todayNpt,
      customerId,
      customerName,
      customerMobile,
      paymentType: params.paymentType,
      recordType,
      totalPaisa,
      paidPaisa: billPaidPaisa,
      duePaisa: billDuePaisa,
      paidPaymentType,
      profitPaisa,
      createdAt: nowIso,
      isCancelled: false,
      cancelReason: '',
      items: billItems,
    };

    const nextUdhaar = [...this.snapshot.udhaarEntries];
    let newUdhaarEntry: LocalUdhaarEntryRecord | null = null;
    if (params.paymentType === 'Udhaar' && customerId && billDuePaisa > 0) {
      const entryNote =
        billPaidPaisa > 0
          ? `Bill ${tempBillNo} (Paid ${Math.round(billPaidPaisa / 100)} / ${Math.round(totalPaisa / 100)})`
          : `Bill ${tempBillNo}`;
      newUdhaarEntry = {
        id: nextTempNegativeId(),
        shopId,
        customerId,
        billId: localBillId,
        billNo: tempBillNo,
        type: 'liya',
        amountPaisa: billDuePaisa,
        paymentType: 'Udhaar',
        note: entryNote,
        nptDate: todayNpt,
        createdAt: nowIso,
      };
      nextUdhaar.unshift(newUdhaarEntry);
    }

    // Write instantly to local snapshot & IndexedDB
    this.snapshot = {
      ...this.snapshot,
      products: updatedProducts,
      customers: nextCustomers,
      udhaarEntries: nextUdhaar,
      bills: [newBill, ...this.snapshot.bills],
    };

    const queueItem: QueuedSyncItem = {
      clientUuid: billUuid,
      shopId,
      seq: nextSeq(),
      opType: 'bill_create',
      createdAt: nowIso,
      nptDate: todayNpt,
      payload: {
        paymentType: params.paymentType,
        recordType,
        customerName,
        customerMobile,
        paidPaisa: billPaidPaisa,
        duePaisa: billDuePaisa,
        paidPaymentType,
        items: Array.from(merged.values()).map(({ prod, qty, ratePaisa }) => ({
          productId: prod.id,
          productClientUuid: this.productUuidByLocalId.get(prod.id),
          qty,
          ...(ratePaisa !== undefined ? { ratePaisa } : {}),
        })),
      },
    };

    await Promise.all([
      upsertLocalBill(shopId, newBill),
      ...Array.from(merged.keys()).map((pid) => {
        const up = updatedProducts.find((p) => p.id === pid);
        return up ? upsertLocalProduct(shopId, up) : Promise.resolve();
      }),
      updatedCustomer ? upsertLocalCustomer(shopId, updatedCustomer) : Promise.resolve(),
      newUdhaarEntry ? upsertLocalUdhaarEntry(shopId, newUdhaarEntry) : Promise.resolve(),
      enqueueSyncItem(queueItem),
    ]);

    await this.refreshPendingCount();

    // Background auto-sync if online
    if (typeof navigator === 'undefined' || navigator.onLine) {
      void this.syncNow();
    }

    return newBill;
  }

  async createProductOfflineFirst(payload: {
    name: string;
    company?: string;
    sku?: string;
    costPrice: number;
    sellPrice: number;
    stock: number;
    lowStockLimit: number;
    unit: ProductUnit;
    photo: string | null;
  }): Promise<ProductDTO> {
    if (!this.shopId) throw new Error('No active shop.');
    const shopId = this.shopId;
    const now = new Date();
    const nowIso = now.toISOString();
    const todayNpt = getNptDateString(now);

    const name = payload.name.trim();
    if (!name) throw new Error('Product name is required.');
    const company = (payload.company ?? '').trim();
    const requestedSku = payload.sku ? normalizeSku(payload.sku) : '';
    const existingSkus = this.snapshot.products.map((p) => p.sku);

    if (requestedSku && existingSkus.some((s) => normalizeSku(s) === requestedSku)) {
      throw new Error(`SKU "${requestedSku}" already exists in your shop.`);
    }
    const sku = requestedSku || generateProductSku(name, company, existingSkus);

    const costPricePaisa = rupeesToPaisa(payload.costPrice);
    const sellPricePaisa = rupeesToPaisa(payload.sellPrice);
    const stock = Math.max(0, Number(payload.stock || 0));
    const lowStockLimit = Math.max(0, Number(payload.lowStockLimit ?? 5));

    const clientUuid = generateClientUuid();
    const localId = nextTempNegativeId();
    this.productUuidByLocalId.set(localId, clientUuid);

    const newProduct: ProductDTO = {
      id: localId,
      shopId,
      name,
      company,
      sku,
      photo: payload.photo,
      costPricePaisa,
      sellPricePaisa,
      stock,
      lowStockLimit,
      unit: payload.unit,
      isActive: true,
      isLowStock: stock <= lowStockLimit,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.snapshot = {
      ...this.snapshot,
      products: [...this.snapshot.products, newProduct].sort((a, b) => a.name.localeCompare(b.name)),
    };

    await Promise.all([
      upsertLocalProduct(shopId, newProduct),
      enqueueSyncItem({
        clientUuid,
        shopId,
        seq: nextSeq(),
        opType: 'product_create',
        createdAt: nowIso,
        nptDate: todayNpt,
        payload: {
          ...payload,
          company,
          sku,
          tempLocalId: localId,
        },
      }),
    ]);

    await this.refreshPendingCount();
    if (typeof navigator === 'undefined' || navigator.onLine) {
      void this.syncNow();
    }
    return newProduct;
  }

  async recordPurchaseOfflineFirst(
    productId: number,
    payload: { supplierName: string; qty: number; costPrice: number }
  ): Promise<ProductDTO> {
    if (!this.shopId) throw new Error('No active shop.');
    const shopId = this.shopId;
    const prod = this.snapshot.products.find((p) => p.id === productId);
    if (!prod) throw new Error('Product not found.');

    const qty = Number(payload.qty);
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('Purchase quantity must be greater than zero.');
    const costPricePaisa = rupeesToPaisa(payload.costPrice);

    const now = new Date();
    const nowIso = now.toISOString();
    const todayNpt = getNptDateString(now);

    const nextStock = Number((prod.stock + qty).toFixed(3));
    const updatedProduct: ProductDTO = {
      ...prod,
      stock: nextStock,
      costPricePaisa,
      isLowStock: nextStock <= prod.lowStockLimit,
      updatedAt: nowIso,
    };

    this.snapshot = {
      ...this.snapshot,
      products: this.snapshot.products.map((p) => (p.id === productId ? updatedProduct : p)),
    };

    await Promise.all([
      upsertLocalProduct(shopId, updatedProduct),
      enqueueSyncItem({
        clientUuid: generateClientUuid(),
        shopId,
        seq: nextSeq(),
        opType: 'purchase_create',
        createdAt: nowIso,
        nptDate: todayNpt,
        payload: {
          productId,
          productClientUuid: this.productUuidByLocalId.get(productId),
          supplierName: payload.supplierName.trim(),
          qty,
          costPrice: payload.costPrice,
        },
      }),
    ]);

    await this.refreshPendingCount();
    if (typeof navigator === 'undefined' || navigator.onLine) {
      void this.syncNow();
    }
    return updatedProduct;
  }

  async recordJamaOfflineFirst(
    customerId: number,
    payload: {
      amount: number;
      paymentType: PaymentType;
      note: string;
      billId?: number | null;
      billNo?: string | null;
    }
  ): Promise<LocalUdhaarEntryRecord> {
    if (!this.shopId) throw new Error('No active shop.');
    const shopId = this.shopId;
    const customer = this.snapshot.customers.find((c) => c.id === customerId);
    if (!customer) throw new Error('Customer not found.');

    const amountPaisa = rupeesToPaisa(payload.amount);
    if (amountPaisa <= 0) throw new Error('Jama amount must be greater than zero.');

    const now = new Date();
    const nowIso = now.toISOString();
    const todayNpt = getNptDateString(now);
    const clientUuid = generateClientUuid();

    const linkedBillId =
      typeof payload.billId === 'number' && payload.billId !== 0 ? payload.billId : null;
    const linkedBillNo = payload.billNo ? payload.billNo.trim() : null;

    // Collect all non-cancelled unpaid bills belonging to this customer (plus explicit target bill if matched)
    const normalizedCustMobile = customer.mobile ? normalizeNepaliMobile(customer.mobile) : '';
    const candidateBills = this.snapshot.bills.filter((b) => {
      if (b.isCancelled) return false;
      const isTarget =
        (linkedBillId !== null && b.id === linkedBillId) ||
        (linkedBillNo !== null && b.billNo === linkedBillNo);
      const matchesCustomer =
        (b.customerId !== null && b.customerId === customerId) ||
        (Boolean(normalizedCustMobile) &&
          normalizeNepaliMobile(b.customerMobile || '') === normalizedCustMobile);
      return isTarget || matchesCustomer;
    });

    const { allocations } = allocateJamaToBills({
      bills: candidateBills,
      amountPaisa,
      targetBillId: linkedBillId,
      targetBillNo: linkedBillNo,
    });

    const updatedBillsMap = new Map<number, BillDTO>();
    const paidViaMethod: Exclude<PaymentType, 'Udhaar'> =
      payload.paymentType === 'eSewa' || payload.paymentType === 'Khalti'
        ? payload.paymentType
        : 'Cash';
    for (const alloc of allocations) {
      const b = alloc.bill;
      updatedBillsMap.set(b.id, {
        ...b,
        paidPaisa: alloc.nextPaidPaisa,
        duePaisa: alloc.nextDuePaisa,
        paidPaymentType: b.paidPaymentType ?? paidViaMethod,
      });
    }

    const updatedBills = Array.from(updatedBillsMap.values());
    const primaryAlloc = allocations[0]?.bill ?? null;
    const resolvedBillId = linkedBillId ?? primaryAlloc?.id ?? null;
    const resolvedBillNo = linkedBillNo ?? primaryAlloc?.billNo ?? null;

    const autoBillSummary =
      allocations.length === 1
        ? `Payment for Bill #${allocations[0].bill.billNo}`
        : allocations.length > 1
          ? `Payment for ${allocations.length} bills (${allocations.map((a) => `#${a.bill.billNo}`).join(', ')})`
          : resolvedBillNo
            ? `Payment for Bill #${resolvedBillNo}`
            : 'Jama repayment';

    const entryNote = payload.note.trim() || autoBillSummary;

    const entry: LocalUdhaarEntryRecord = {
      id: nextTempNegativeId(),
      shopId,
      customerId,
      billId: resolvedBillId,
      billNo: resolvedBillNo,
      type: 'jama',
      amountPaisa,
      paymentType: payload.paymentType,
      note: entryNote,
      nptDate: todayNpt,
      createdAt: nowIso,
      clientUuid,
    };

    const nextBills =
      updatedBillsMap.size > 0
        ? this.snapshot.bills.map((b) => updatedBillsMap.get(b.id) ?? b)
        : this.snapshot.bills;

    this.snapshot = {
      ...this.snapshot,
      bills: nextBills,
      udhaarEntries: [entry, ...this.snapshot.udhaarEntries],
    };

    await Promise.all([
      upsertLocalUdhaarEntry(shopId, entry),
      ...updatedBills.map((ub) => upsertLocalBill(shopId, ub)),
      enqueueSyncItem({
        clientUuid,
        shopId,
        seq: nextSeq(),
        opType: 'jama_create',
        createdAt: nowIso,
        nptDate: todayNpt,
        payload: {
          customerId,
          customerMobile: customer.mobile,
          amount: payload.amount,
          paymentType: payload.paymentType,
          note: entryNote,
          ...(linkedBillId !== null ? { billId: linkedBillId } : {}),
          ...(linkedBillNo ? { billNo: linkedBillNo } : {}),
        },
      }),
    ]);

    await this.refreshPendingCount();
    if (typeof navigator === 'undefined' || navigator.onLine) {
      void this.syncNow();
    }
    return entry;
  }

  async settleBillPaymentOfflineFirst(
    bill: BillDTO,
    payload: {
      amount: number;
      paymentType: Exclude<PaymentType, 'Udhaar'>;
      note?: string;
    }
  ): Promise<{ bill: BillDTO; entry: LocalUdhaarEntryRecord }> {
    if (!this.shopId) throw new Error('No active shop.');
    if (bill.isCancelled) throw new Error('Cannot add payment to a cancelled bill.');
    const amountPaisa = rupeesToPaisa(payload.amount);
    if (amountPaisa <= 0) throw new Error('Payment amount must be greater than zero.');

    const currentPaid =
      typeof bill.paidPaisa === 'number'
        ? bill.paidPaisa
        : bill.paymentType === 'Udhaar'
          ? 0
          : bill.totalPaisa;
    const currentDue = Math.max(0, bill.totalPaisa - currentPaid);
    if (amountPaisa > currentDue) {
      throw new Error(`Payment cannot exceed remaining due (${Math.round(currentDue / 100)}).`);
    }

    // Find or lazily create local customer matching bill mobile / customerId
    const normalizedMobile = bill.customerMobile ? normalizeNepaliMobile(bill.customerMobile) : '';
    let customer =
      (bill.customerId ? this.snapshot.customers.find((c) => c.id === bill.customerId) : undefined) ||
      (normalizedMobile
        ? this.snapshot.customers.find((c) => c.mobile === normalizedMobile)
        : undefined);

    if (!customer) {
      customer = {
        id: nextTempNegativeId(),
        shopId: this.shopId,
        name: bill.customerName || normalizedMobile || `Bill ${bill.billNo}`,
        mobile: normalizedMobile,
        createdAt: new Date().toISOString(),
      };
      this.snapshot = {
        ...this.snapshot,
        customers: [...this.snapshot.customers, customer],
      };
      await upsertLocalCustomer(this.shopId, customer);
    }

    const entry = await this.recordJamaOfflineFirst(customer.id, {
      amount: payload.amount,
      paymentType: payload.paymentType,
      note: (payload.note || '').trim() || `Payment for Bill #${bill.billNo}`,
      billId: bill.id,
      billNo: bill.billNo,
    });

    const refreshedBill =
      this.snapshot.bills.find((b) => b.id === bill.id || b.billNo === bill.billNo) ?? {
        ...bill,
        paidPaisa: Math.min(bill.totalPaisa, currentPaid + amountPaisa),
        duePaisa: Math.max(0, currentDue - amountPaisa),
      };

    return { bill: refreshedBill, entry };
  }
}

export const syncEngine = new OfflineSyncManager();

export function useSyncSnapshot() {
  const [status, setStatus] = useState<SyncStatusState>(() => syncEngine.getStatus());
  const [snapshot, setSnapshot] = useState<ShopOfflineSnapshot>(() => syncEngine.getSnapshot());

  useEffect(() => {
    const update = () => {
      setStatus(syncEngine.getStatus());
      setSnapshot(syncEngine.getSnapshot());
    };
    update();
    return syncEngine.subscribe(update);
  }, []);

  return { status, snapshot };
}

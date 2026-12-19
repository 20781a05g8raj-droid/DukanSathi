import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import type {
  AdminPlatformSummaryDTO,
  AdminShopDTO,
  AdminShopOverviewDTO,
  BillDTO,
  BillItemDTO,
  CustomerSummaryDTO,
  LocalCustomerRecord,
  LocalUdhaarEntryRecord,
  ProductDTO,
  ShopDTO,
  SyncPushOperationDTO,
  SyncPushResultDTO,
  UdhaarEntryDTO,
  UserDTO,
} from './api';
import {
  generateProductSku,
  isShopPlanExpired,
  isValidNepaliMobile,
  normalizeNepaliMobile,
  normalizeSku,
  type BillRecordType,
  type Language,
  type PaymentType,
  type ProductUnit,
  type ShopPlan,
} from './businessRules';
import {
  authEmailToMobile,
  BOOTSTRAP_ADMIN_EMAIL,
  createMobileAccountWithoutSwitching,
  db,
  handleFirestoreError,
  isAuthorizedFirebaseUser,
  isMobileAuthFirebaseUser,
  OperationType,
  SUPER_ADMIN_MOBILE_ID,
} from './firebase';
import {
  computeLocalCustomerHistory,
  computeLocalDailyReport,
  computeLocalMonthlyReport,
  computeLocalUdhaarSummary,
} from './localReports';
import {
  allocateJamaToBills,
  computeLineAmountPaisa,
  computeLineProfitPaisa,
  rupeesToPaisa,
} from './money';
import type { ShopOfflineSnapshot } from './offlineDb';
import { getNptDateOffsetString, getNptDateString, getNptMonthString } from './timezone';

function clip(str: string | null | undefined, max: number): string {
  return (str ?? '').trim().slice(0, max);
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function makeNumericId(): number {
  return Math.max(1, Math.floor((Date.now() % 900_000_000) + Math.floor(Math.random() * 1000)));
}

function safeId(prefix: string, raw: string | number): string {
  const clean = String(raw).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  return `${prefix}_${clean || makeNumericId()}`.slice(0, 120);
}

function productDocId(localId: number): string {
  return `prod_${String(Math.trunc(localId)).replace('-', 'n')}`;
}

function billDocId(localId: number): string {
  return `bill_${String(Math.trunc(localId)).replace('-', 'n')}`;
}

function customerDocId(localId: number): string {
  return `cust_${String(Math.trunc(localId)).replace('-', 'n')}`;
}

function entryDocId(localId: number): string {
  return `entry_${String(Math.trunc(localId)).replace('-', 'n')}`;
}

function mapShopDoc(id: string, d: DocumentData): ShopDTO {
  return {
    id: typeof d.localShopId === 'number' && d.localShopId > 0 ? d.localShopId : 1,
    name: String(d.name ?? 'My Shop'),
    address: String(d.address ?? ''),
    phone: String(d.phone ?? ''),
    pan: String(d.pan ?? ''),
    logo: null,
    plan: (d.plan as ShopPlan) || 'Demo',
    planExpiry: String(d.planExpiry ?? getNptDateOffsetString(30)),
    isActive: d.isActive !== false,
    language: (d.language as Language) === 'en' ? 'en' : 'ne',
  };
}

function mapProductDoc(d: DocumentData, fallbackId: number, localShopId: number): ProductDTO {
  const stock = Number(d.stock ?? 0);
  const lowStockLimit = Number(d.lowStockLimit ?? 5);
  return {
    id: typeof d.localId === 'number' ? d.localId : fallbackId,
    shopId: localShopId,
    name: String(d.name ?? ''),
    company: String(d.company ?? ''),
    sku: String(d.sku ?? ''),
    photo: null,
    costPricePaisa: Math.max(0, Math.round(Number(d.costPricePaisa ?? 0))),
    sellPricePaisa: Math.max(0, Math.round(Number(d.sellPricePaisa ?? 0))),
    stock,
    lowStockLimit,
    unit: (['piece', 'kg', 'litre', 'packet'].includes(String(d.unit))
      ? d.unit
      : 'piece') as ProductUnit,
    isActive: d.isActive !== false,
    isLowStock: stock <= lowStockLimit,
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
  };
}

function mapBillDoc(d: DocumentData, fallbackId: number, localShopId: number, items?: BillItemDTO[]): BillDTO {
  const paidPaymentType =
    d.paidPaymentType === 'eSewa' || d.paidPaymentType === 'Khalti' || d.paidPaymentType === 'Cash'
      ? (d.paidPaymentType as Exclude<PaymentType, 'Udhaar'>)
      : undefined;
  return {
    id: typeof d.localId === 'number' ? d.localId : fallbackId,
    shopId: localShopId,
    billNo: String(d.billNo ?? ''),
    nptDate: String(d.nptDate ?? getNptDateString()),
    customerId: null,
    customerName: String(d.customerName ?? ''),
    customerMobile: String(d.customerMobile ?? ''),
    paymentType: (['Cash', 'eSewa', 'Khalti', 'Udhaar'].includes(String(d.paymentType))
      ? d.paymentType
      : 'Cash') as PaymentType,
    recordType: d.recordType === 'record' ? 'record' : 'bill',
    totalPaisa: Math.max(0, Math.round(Number(d.totalPaisa ?? 0))),
    ...(typeof d.paidPaisa === 'number' ? { paidPaisa: Math.max(0, Math.round(d.paidPaisa)) } : {}),
    ...(typeof d.duePaisa === 'number' ? { duePaisa: Math.max(0, Math.round(d.duePaisa)) } : {}),
    ...(paidPaymentType ? { paidPaymentType } : {}),
    profitPaisa: Math.round(Number(d.profitPaisa ?? 0)),
    createdAt: toIsoString(d.createdAt),
    isCancelled: Boolean(d.isCancelled),
    cancelReason: String(d.cancelReason ?? ''),
    ...(items ? { items } : {}),
  };
}

export function isBootstrapAdminUser(user: User | null): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return user.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
}

export async function isCloudAdminUser(user: User): Promise<boolean> {
  if (isBootstrapAdminUser(user)) return true;
  if (!isAuthorizedFirebaseUser(user)) return false;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function ensureCloudAdminRecord(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const adminPath = `admins/${user.uid}`;
  try {
    const ref = doc(db, 'admins', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: clip(user.email || BOOTSTRAP_ADMIN_EMAIL, 160).toLowerCase(),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, adminPath);
  }
}

async function ensureUserDocs(user: User, role: 'admin' | 'owner', activeShopDocId?: string) {
  const userPath = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    const displayName = clip(user.displayName || user.email || 'User', 120) || 'User';
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName,
        role,
        ...(activeShopDocId ? { activeShopId: clip(activeShopDocId, 128) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        userRef,
        {
          displayName,
          ...(activeShopDocId ? { activeShopId: clip(activeShopDocId, 128) } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  const privPath = `users/${user.uid}/private/info`;
  try {
    const privRef = doc(db, 'users', user.uid, 'private', 'info');
    const privSnap = await getDoc(privRef);
    const mobileAlias = authEmailToMobile(user.email);
    const email = mobileAlias ? '' : clip(user.email || '', 160).toLowerCase();
    const mobileVal = mobileAlias || (role === 'admin' ? SUPER_ADMIN_MOBILE_ID : '');
    if (!privSnap.exists()) {
      await setDoc(privRef, {
        uid: user.uid,
        email,
        mobile: mobileVal,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        privRef,
        {
          email,
          ...(mobileVal ? { mobile: mobileVal } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privPath);
  }
}

export interface ResolvedCloudSession {
  user: UserDTO;
  shop: ShopDTO | null;
  shopDocId: string | null;
  ownerUid: string;
  blockedReason?: string;
}

export async function resolveCloudSession(
  firebaseUser: User,
  options?: { preferMode?: 'shop' | 'admin'; shopNameHint?: string; ownerNameHint?: string }
): Promise<ResolvedCloudSession> {
  if (!isAuthorizedFirebaseUser(firebaseUser)) {
    throw new Error('Please sign in with a verified Google account or a 10-digit Mobile + Password login.');
  }

  const isMobileLogin = isMobileAuthFirebaseUser(firebaseUser);
  const mobileFromAlias = authEmailToMobile(firebaseUser.email);

  const isAdmin = await isCloudAdminUser(firebaseUser);
  if (isAdmin && options?.preferMode !== 'shop') {
    if (firebaseUser.emailVerified) {
      await ensureCloudAdminRecord(firebaseUser);
    }
    await ensureUserDocs(firebaseUser, 'admin');
    return {
      user: {
        id: 1,
        shopId: null,
        name: clip(firebaseUser.displayName || 'Raaz (Super Admin)', 120) || 'Raaz (Super Admin)',
        mobile: mobileFromAlias || SUPER_ADMIN_MOBILE_ID,
        role: 'admin',
      },
      shop: null,
      shopDocId: null,
      ownerUid: firebaseUser.uid,
    };
  }

  if (options?.preferMode === 'admin' && !isAdmin) {
    if (isMobileLogin) {
      throw new Error(
        `Mobile ID ${mobileFromAlias || SUPER_ADMIN_MOBILE_ID} is not enabled for Super Admin yet. First sign in once with Google (${BOOTSTRAP_ADMIN_EMAIL}) and set your Mobile Login Password in Admin Panel → Account.`
      );
    }
    throw new Error(
      `This Google account (${firebaseUser.email || 'unknown'}) is not authorized for Super Admin. Use ${BOOTSTRAP_ADMIN_EMAIL}.`
    );
  }

  // Shopkeeper login: find owned shop first
  const uid = firebaseUser.uid;
  const emailLower = firebaseUser.emailVerified ? (firebaseUser.email || '').trim().toLowerCase() : '';
  let shopDocId: string | null = null;
  let shopData: DocumentData | null = null;

  try {
    const ownedSnap = await getDocs(
      query(collection(db, 'shops'), where('ownerUid', '==', uid), limit(1))
    );
    if (!ownedSnap.empty) {
      shopDocId = ownedSnap.docs[0].id;
      shopData = ownedSnap.docs[0].data();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'shops');
  }

  // Check if Super Admin pre-created an unclaimed shop for this VERIFIED Google email
  if (!shopDocId && firebaseUser.emailVerified && emailLower) {
    try {
      const unclaimedSnap = await getDocs(
        query(
          collection(db, 'shops'),
          where('ownerEmail', '==', emailLower),
          where('claimed', '==', false),
          limit(1)
        )
      );
      if (!unclaimedSnap.empty) {
        const candidate = unclaimedSnap.docs[0];
        shopDocId = candidate.id;
        await updateDoc(doc(db, 'shops', shopDocId), {
          ownerUid: uid,
          claimed: true,
          updatedAt: serverTimestamp(),
        });
        shopData = { ...candidate.data(), ownerUid: uid, claimed: true };
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `shops/${shopDocId ?? 'claim'}`);
    }
  }

  // First-time shopkeeper: auto-provision a clean 7-day Demo workspace in Firestore
  if (!shopDocId || !shopData) {
    const localShopId = makeNumericId();
    shopDocId = safeId('shop', `${uid.slice(0, 24)}_${localShopId}`);
    const fallbackName = options?.ownerNameHint?.trim() || firebaseUser.displayName || mobileFromAlias || 'My Shop';
    const displayName = clip(fallbackName, 120) || 'My Shop';
    const shopName = clip(options?.shopNameHint?.trim() || `${displayName}'s Shop`, 160);
    const newShop = {
      ownerUid: uid,
      localShopId,
      name: shopName,
      address: '',
      phone: mobileFromAlias,
      pan: '',
      plan: 'Demo' as ShopPlan,
      planExpiry: getNptDateOffsetString(7),
      isActive: true,
      language: 'ne' as Language,
      ownerName: displayName,
      ownerMobile: mobileFromAlias,
      ownerEmail: emailLower,
      claimed: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'shops', shopDocId), newShop);
      shopData = newShop;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `shops/${shopDocId}`);
    }
  }

  await ensureUserDocs(firebaseUser, 'owner', shopDocId);
  const shop = mapShopDoc(shopDocId, shopData);

  let blockedReason: string | undefined;
  if (!shop.isActive) {
    blockedReason = 'Your shop has been paused by the Super Admin. Please contact support.';
  } else if (isShopPlanExpired(shop.planExpiry, getNptDateString())) {
    blockedReason = `Your ${shop.plan} plan expired on ${shop.planExpiry}. Please contact support to renew.`;
  }

  return {
    user: {
      id: shop.id,
      shopId: shop.id,
      name: clip(String(shopData.ownerName || firebaseUser.displayName || 'Shop Owner'), 120),
      mobile: String(shopData.ownerMobile || mobileFromAlias || ''),
      role: 'owner',
    },
    shop,
    shopDocId,
    ownerUid: uid,
    blockedReason,
  };
}

// ==================== SHOPKEEPER FIRESTORE SYNC ====================

export async function fetchCloudBillItems(params: {
  shopDocId: string;
  ownerUid: string;
  billLocalId: number;
  isAdmin?: boolean;
}): Promise<BillItemDTO[]> {
  const { shopDocId, ownerUid, billLocalId, isAdmin } = params;
  const scopeFilter = isAdmin ? [] : [where('ownerUid', '==', ownerUid)];
  const bSnap = await getDocs(
    query(
      collection(db, 'shops', shopDocId, 'bills'),
      ...scopeFilter,
      where('localId', '==', billLocalId),
      limit(1)
    )
  );
  if (bSnap.empty) return [];
  const itSnap = await getDocs(
    query(collection(db, 'shops', shopDocId, 'bills', bSnap.docs[0].id, 'items'), ...scopeFilter, limit(50))
  );
  return itSnap.docs.map((itDoc, j) => {
    const it = itDoc.data();
    return {
      id: j + 1,
      productId: Number(it.productId ?? 0),
      productName: String(it.productName ?? 'Item'),
      unit: String(it.unit ?? 'piece'),
      qty: Number(it.qty ?? 1),
      ratePaisa: Number(it.ratePaisa ?? 0),
      costRatePaisa: Number(it.costRatePaisa ?? 0),
      amountPaisa: Number(it.amountPaisa ?? 0),
      profitPaisa: Number(it.profitPaisa ?? 0),
    };
  });
}

export async function pullCloudShopSnapshot(params: {
  shopDocId: string;
  ownerUid: string;
  localShopId: number;
  isAdmin?: boolean;
  existingBills?: BillDTO[];
}): Promise<{ shop: ShopDTO; snapshot: ShopOfflineSnapshot }> {
  const { shopDocId, ownerUid, localShopId, isAdmin, existingBills } = params;
  const nowIso = new Date().toISOString();

  const scopeFilter = isAdmin ? [] : [where('ownerUid', '==', ownerUid)];

  let shopSnap, prodDocs, billDocs, custDocs, entryDocs;
  try {
    [shopSnap, prodDocs, billDocs, custDocs, entryDocs] = await Promise.all([
      getDoc(doc(db, 'shops', shopDocId)),
      getDocs(query(collection(db, 'shops', shopDocId, 'products'), ...scopeFilter, limit(250))),
      getDocs(query(collection(db, 'shops', shopDocId, 'bills'), ...scopeFilter, limit(150))),
      getDocs(query(collection(db, 'shops', shopDocId, 'customers'), ...scopeFilter, limit(250))),
      getDocs(query(collection(db, 'shops', shopDocId, 'udhaarEntries'), ...scopeFilter, limit(300))),
    ]);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `shops/${shopDocId}/*`);
  }

  const shop = shopSnap.exists() ? mapShopDoc(shopDocId, shopSnap.data()) : {
    id: localShopId,
    name: 'My Shop',
    address: '',
    phone: '',
    pan: '',
    logo: null,
    plan: 'Demo' as ShopPlan,
    planExpiry: getNptDateOffsetString(30),
    isActive: true,
    language: 'ne' as Language,
  };

  const products: ProductDTO[] = prodDocs.docs
    .map((d, i) => mapProductDoc(d.data(), i + 1, shop.id))
    .filter((p) => p.isActive)
    .sort((a, b) => a.name.localeCompare(b.name));

  // Build cache map of already-loaded bill items to avoid N+1 Firestore reads on every sync
  const cachedItemsByBillNo = new Map<string, BillItemDTO[]>();
  const cachedItemsById = new Map<number, BillItemDTO[]>();
  if (existingBills) {
    for (const eb of existingBills) {
      if (eb.items && eb.items.length > 0) {
        if (eb.billNo) cachedItemsByBillNo.set(eb.billNo, eb.items);
        if (eb.id > 0) cachedItemsById.set(eb.id, eb.items);
      }
    }
  }

  // Sort bill docs newest-first before deciding which uncached recent bills to hydrate
  const sortedBillDocs = [...billDocs.docs].sort((a, b) => {
    const aIso = toIsoString(a.data().createdAt);
    const bIso = toIsoString(b.data().createdAt);
    return aIso < bIso ? 1 : aIso > bIso ? -1 : 0;
  });

  // Only fetch items subcollection for up to 15 newest bills that are missing cached items
  let fetchBudget = 15;
  const billsWithItems: BillDTO[] = await Promise.all(
    sortedBillDocs.map(async (bDoc, i) => {
      const bd = bDoc.data();
      const billNo = String(bd.billNo ?? '');
      const localId = typeof bd.localId === 'number' ? bd.localId : i + 1;
      const cached =
        (billNo && cachedItemsByBillNo.get(billNo)) ||
        cachedItemsById.get(localId);

      if (cached && cached.length > 0) {
        return mapBillDoc(bd, i + 1, shop.id, cached);
      }

      if (fetchBudget <= 0) {
        return mapBillDoc(bd, i + 1, shop.id, []);
      }
      fetchBudget -= 1;

      let items: BillItemDTO[] = [];
      try {
        const itSnap = await getDocs(
          query(collection(db, 'shops', shopDocId, 'bills', bDoc.id, 'items'), ...scopeFilter, limit(50))
        );
        items = itSnap.docs.map((itDoc, j) => {
          const it = itDoc.data();
          return {
            id: j + 1,
            productId: Number(it.productId ?? 0),
            productName: String(it.productName ?? 'Item'),
            unit: String(it.unit ?? 'piece'),
            qty: Number(it.qty ?? 1),
            ratePaisa: Number(it.ratePaisa ?? 0),
            costRatePaisa: Number(it.costRatePaisa ?? 0),
            amountPaisa: Number(it.amountPaisa ?? 0),
            profitPaisa: Number(it.profitPaisa ?? 0),
          };
        });
      } catch {
        items = [];
      }
      return mapBillDoc(bd, i + 1, shop.id, items);
    })
  );
  billsWithItems.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id));

  const customers: LocalCustomerRecord[] = custDocs.docs.map((d, i) => {
    const cd = d.data();
    return {
      id: typeof cd.localId === 'number' ? cd.localId : i + 1,
      shopId: shop.id,
      name: String(cd.name ?? ''),
      mobile: String(cd.mobile ?? ''),
      createdAt: toIsoString(cd.createdAt),
    };
  });

  const udhaarEntries: LocalUdhaarEntryRecord[] = entryDocs.docs
    .map((d, i) => {
      const ed = d.data();
      return {
        id: typeof ed.localId === 'number' ? ed.localId : i + 1,
        shopId: shop.id,
        customerId: Number(ed.customerId ?? 0),
        billId: typeof ed.billId === 'number' ? ed.billId : null,
        billNo: ed.billNo ? String(ed.billNo) : null,
        type: (ed.type === 'jama' ? 'jama' : 'liya') as 'liya' | 'jama',
        amountPaisa: Number(ed.amountPaisa ?? 0),
        paymentType: (['Cash', 'eSewa', 'Khalti', 'Udhaar'].includes(String(ed.paymentType))
          ? ed.paymentType
          : 'Udhaar') as PaymentType,
        note: String(ed.note ?? ''),
        nptDate: String(ed.nptDate ?? getNptDateString()),
        createdAt: toIsoString(ed.createdAt),
      };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id));

  return {
    shop,
    snapshot: {
      products,
      customers,
      udhaarEntries,
      bills: billsWithItems,
      lastSyncedAt: nowIso,
    },
  };
}

export async function pushCloudSyncOperations(params: {
  shopDocId: string;
  ownerUid: string;
  localShopId: number;
  items: SyncPushOperationDTO[];
  currentSnapshot: ShopOfflineSnapshot;
}): Promise<SyncPushResultDTO[]> {
  const { shopDocId, ownerUid, currentSnapshot } = params;
  const results: SyncPushResultDTO[] = [];

  // Track mapping from temp negative product ID / clientUuid -> final positive localId
  const prodIdByUuid = new Map<string, number>();
  const prodMap = new Map<number, ProductDTO>();
  for (const p of currentSnapshot.products) {
    prodMap.set(p.id, p);
  }
  const customerByMobile = new Map<string, LocalCustomerRecord>();
  for (const c of currentSnapshot.customers) {
    if (c.mobile) customerByMobile.set(c.mobile, c);
  }

  for (const op of params.items) {
    try {
      if (op.opType === 'product_create') {
        const payload = op.payload;
        const name = clip(String(payload.name ?? ''), 160);
        if (!name) throw new Error('Product name is required.');
        const company = clip(String(payload.company ?? ''), 100);
        const existingSkus = Array.from(prodMap.values()).map((p) => p.sku);
        const requestedSku = payload.sku ? normalizeSku(String(payload.sku)) : '';
        const sku = clip(requestedSku || generateProductSku(name, company, existingSkus), 64);

        const rawTempId = typeof payload.tempLocalId === 'number' ? payload.tempLocalId : null;
        const serverId = makeNumericId();
        const costPricePaisa = rupeesToPaisa(Number(payload.costPrice ?? 0));
        const sellPricePaisa = rupeesToPaisa(Number(payload.sellPrice ?? 0));
        const stock = Math.max(0, Number(payload.stock ?? 0));
        const lowStockLimit = Math.max(0, Number(payload.lowStockLimit ?? 5));
        const unit = (['piece', 'kg', 'litre', 'packet'].includes(String(payload.unit))
          ? payload.unit
          : 'piece') as ProductUnit;

        const docId = safeId('prod', op.clientUuid);
        await setDoc(doc(db, 'shops', shopDocId, 'products', docId), {
          ownerUid,
          localId: serverId,
          name,
          company,
          sku,
          costPricePaisa,
          sellPricePaisa,
          stock,
          lowStockLimit,
          unit,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const newProd: ProductDTO = {
          id: serverId,
          shopId: params.localShopId,
          name,
          company,
          sku,
          photo: null,
          costPricePaisa,
          sellPricePaisa,
          stock,
          lowStockLimit,
          unit,
          isActive: true,
          isLowStock: stock <= lowStockLimit,
          createdAt: op.createdAt,
          updatedAt: op.createdAt,
        };
        prodMap.set(serverId, newProd);
        if (rawTempId !== null) prodMap.set(rawTempId, newProd);
        prodIdByUuid.set(op.clientUuid, serverId);
        results.push({ clientUuid: op.clientUuid, opType: op.opType, status: 'synced', serverId });
      } else if (op.opType === 'purchase_create') {
        const payload = op.payload;
        const refUuid = typeof payload.productClientUuid === 'string' ? payload.productClientUuid : '';
        const targetLocalId = (refUuid && prodIdByUuid.get(refUuid)) || Number(payload.productId ?? 0);
        const qty = Number(payload.qty ?? 0);
        if (!Number.isFinite(qty) || qty <= 0) throw new Error('Invalid purchase qty.');
        const costPricePaisa = rupeesToPaisa(Number(payload.costPrice ?? 0));

        const qSnap = await getDocs(
          query(
            collection(db, 'shops', shopDocId, 'products'),
            where('ownerUid', '==', ownerUid),
            where('localId', '==', targetLocalId),
            limit(1)
          )
        );
        if (!qSnap.empty) {
          const pDoc = qSnap.docs[0];
          const nextStock = Number((Number(pDoc.data().stock ?? 0) + qty).toFixed(3));
          await updateDoc(pDoc.ref, {
            stock: nextStock,
            costPricePaisa,
            updatedAt: serverTimestamp(),
          });
        }
        results.push({ clientUuid: op.clientUuid, opType: op.opType, status: 'synced' });
      } else if (op.opType === 'bill_create') {
        const payload = op.payload;
        const paymentType = (['Cash', 'eSewa', 'Khalti', 'Udhaar'].includes(String(payload.paymentType))
          ? payload.paymentType
          : 'Cash') as PaymentType;
        const recordType: BillRecordType = payload.recordType === 'record' ? 'record' : 'bill';
        const customerName = clip(String(payload.customerName ?? ''), 120);
        const rawMobile = String(payload.customerMobile ?? '').trim();
        const customerMobile = rawMobile ? normalizeNepaliMobile(rawMobile) : '';
        if (paymentType === 'Udhaar' && (!customerName || !isValidNepaliMobile(customerMobile))) {
          throw new Error('Customer name and 10-digit mobile required for Udhaar.');
        }

        const rawItems = Array.isArray(payload.items) ? (payload.items as Array<Record<string, unknown>>) : [];
        if (rawItems.length === 0) throw new Error('Bill must have at least one item.');

        const billId = safeId('bill', op.clientUuid);
        const localBillId = makeNumericId();
        const billNo = `${op.nptDate.replace(/-/g, '')}-${String(localBillId).slice(-4)}`;

        const batch = writeBatch(db);
        const billRef = doc(db, 'shops', shopDocId, 'bills', billId);
        let totalPaisa = 0;
        let profitPaisa = 0;
        const itemDocs: Array<{ id: string; data: Record<string, unknown> }> = [];

        for (let idx = 0; idx < rawItems.length; idx++) {
          const rawIt = rawItems[idx];
          const refUuid = typeof rawIt.productClientUuid === 'string' ? rawIt.productClientUuid : '';
          const resolvedProdId = (refUuid && prodIdByUuid.get(refUuid)) || Number(rawIt.productId ?? 0);
          const qty = Number(rawIt.qty ?? 1);
          const cachedProd = prodMap.get(resolvedProdId);

          // Query Firestore product doc to read authoritative stock/price and decrement atomically
          const pSnap = await getDocs(
            query(
              collection(db, 'shops', shopDocId, 'products'),
              where('ownerUid', '==', ownerUid),
              where('localId', '==', resolvedProdId),
              limit(1)
            )
          );
          const pDoc = !pSnap.empty ? pSnap.docs[0] : null;
          const pName = clip(String(pDoc?.data().name ?? cachedProd?.name ?? 'Item'), 160);
          const unit = (['piece', 'kg', 'litre', 'packet'].includes(
            String(pDoc?.data().unit ?? cachedProd?.unit ?? 'piece')
          )
            ? String(pDoc?.data().unit ?? cachedProd?.unit ?? 'piece')
            : 'piece') as ProductUnit;
          const costRatePaisa = Math.max(
            0,
            Math.round(Number(pDoc?.data().costPricePaisa ?? cachedProd?.costPricePaisa ?? 0))
          );
          const sellRateDefault = Math.max(
            0,
            Math.round(Number(pDoc?.data().sellPricePaisa ?? cachedProd?.sellPricePaisa ?? 0))
          );
          const ratePaisa =
            typeof rawIt.ratePaisa === 'number' && Number.isInteger(rawIt.ratePaisa) && rawIt.ratePaisa >= 0
              ? rawIt.ratePaisa
              : sellRateDefault;

          const amountPaisa = computeLineAmountPaisa(qty, ratePaisa);
          const lineProfitPaisa = computeLineProfitPaisa(qty, ratePaisa, costRatePaisa);
          totalPaisa += amountPaisa;
          profitPaisa += lineProfitPaisa;

          if (pDoc) {
            const nextStock = Math.max(0, Number((Number(pDoc.data().stock ?? 0) - qty).toFixed(3)));
            batch.update(pDoc.ref, {
              stock: nextStock,
              updatedAt: serverTimestamp(),
            });
          }

          itemDocs.push({
            id: `item_${idx + 1}`,
            data: {
              ownerUid,
              productId: Math.trunc(resolvedProdId),
              productName: pName,
              unit,
              qty,
              ratePaisa,
              costRatePaisa,
              amountPaisa,
              profitPaisa: lineProfitPaisa,
              createdAt: serverTimestamp(),
            },
          });
        }

        const safeTotalPaisa = Math.max(0, Math.round(totalPaisa));
        const rawPaidParam =
          typeof payload.paidPaisa === 'number' && Number.isFinite(payload.paidPaisa)
            ? Math.round(payload.paidPaisa)
            : 0;
        const paidPaymentType: Exclude<PaymentType, 'Udhaar'> =
          payload.paidPaymentType === 'eSewa' || payload.paidPaymentType === 'Khalti'
            ? payload.paidPaymentType
            : paymentType === 'eSewa' || paymentType === 'Khalti'
              ? paymentType
              : 'Cash';
        const billPaidPaisa =
          paymentType === 'Udhaar'
            ? Math.min(safeTotalPaisa, Math.max(0, rawPaidParam))
            : safeTotalPaisa;
        const billDuePaisa = Math.max(0, safeTotalPaisa - billPaidPaisa);

        batch.set(billRef, {
          ownerUid,
          localId: localBillId,
          billNo,
          nptDate: op.nptDate,
          customerName,
          customerMobile,
          paymentType,
          recordType,
          totalPaisa: safeTotalPaisa,
          paidPaisa: billPaidPaisa,
          duePaisa: billDuePaisa,
          paidPaymentType,
          profitPaisa: Math.round(profitPaisa),
          isCancelled: false,
          cancelReason: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        for (const it of itemDocs) {
          batch.set(doc(db, 'shops', shopDocId, 'bills', billId, 'items', it.id), it.data);
        }

        if (paymentType === 'Udhaar' && customerMobile && billDuePaisa > 0) {
          let custLocalId = customerByMobile.get(customerMobile)?.id;
          const custSnap = await getDocs(
            query(
              collection(db, 'shops', shopDocId, 'customers'),
              where('ownerUid', '==', ownerUid),
              where('mobile', '==', customerMobile),
              limit(1)
            )
          );
          if (!custSnap.empty) {
            const cDoc = custSnap.docs[0];
            custLocalId = Number(cDoc.data().localId ?? custLocalId ?? makeNumericId());
            const nextBal = Math.round(Number(cDoc.data().balancePaisa ?? 0) + billDuePaisa);
            batch.update(cDoc.ref, {
              name: customerName || String(cDoc.data().name ?? customerMobile),
              balancePaisa: nextBal,
              lastEntryDate: op.nptDate,
              updatedAt: serverTimestamp(),
            });
          } else {
            custLocalId = makeNumericId();
            const custRef = doc(db, 'shops', shopDocId, 'customers', customerDocId(custLocalId));
            batch.set(custRef, {
              ownerUid,
              localId: custLocalId,
              name: customerName || customerMobile,
              mobile: customerMobile,
              balancePaisa: billDuePaisa,
              lastEntryDate: op.nptDate,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            customerByMobile.set(customerMobile, {
              id: custLocalId,
              shopId: params.localShopId,
              name: customerName || customerMobile,
              mobile: customerMobile,
            });
          }

          const entryNote =
            billPaidPaisa > 0
              ? `Bill ${billNo} (Paid ${Math.round(billPaidPaisa / 100)} / ${Math.round(safeTotalPaisa / 100)})`
              : `Bill ${billNo}`;
          const entryRef = doc(db, 'shops', shopDocId, 'udhaarEntries', safeId('entry', op.clientUuid));
          batch.set(entryRef, {
            ownerUid,
            localId: makeNumericId(),
            customerId: Math.trunc(custLocalId),
            billId: localBillId,
            billNo,
            type: 'liya',
            amountPaisa: Math.max(1, billDuePaisa),
            paymentType: 'Udhaar',
            note: clip(entryNote, 240),
            nptDate: op.nptDate,
            createdAt: serverTimestamp(),
          });
        }

        await batch.commit();
        results.push({ clientUuid: op.clientUuid, opType: op.opType, status: 'synced', serverId: localBillId, billNo });
      } else if (op.opType === 'jama_create') {
        const payload = op.payload;
        const customerMobile = normalizeNepaliMobile(String(payload.customerMobile ?? ''));
        const amountPaisa = rupeesToPaisa(Number(payload.amount ?? 0));
        if (amountPaisa <= 0) throw new Error('Invalid jama amount.');
        const paymentType = (['Cash', 'eSewa', 'Khalti'].includes(String(payload.paymentType))
          ? payload.paymentType
          : 'Cash') as Exclude<PaymentType, 'Udhaar'>;
        const linkedBillId =
          typeof payload.billId === 'number' && Number.isInteger(payload.billId) && payload.billId > 0
            ? payload.billId
            : null;
        const linkedBillNo =
          typeof payload.billNo === 'string' && payload.billNo.trim()
            ? clip(payload.billNo, 48)
            : null;
        const note = clip(
          String(payload.note ?? (linkedBillNo ? `Payment for Bill ${linkedBillNo}` : 'Jama repayment')),
          240
        );

        const custSnap = await getDocs(
          query(
            collection(db, 'shops', shopDocId, 'customers'),
            where('ownerUid', '==', ownerUid),
            where('mobile', '==', customerMobile),
            limit(1)
          )
        );
        let custLocalId = Number(payload.customerId ?? 0);
        const batch = writeBatch(db);
        if (!custSnap.empty) {
          const cDoc = custSnap.docs[0];
          custLocalId = Number(cDoc.data().localId ?? custLocalId);
          const nextBal = Math.round(Number(cDoc.data().balancePaisa ?? 0) - amountPaisa);
          batch.update(cDoc.ref, {
            balancePaisa: nextBal,
            lastEntryDate: op.nptDate,
            updatedAt: serverTimestamp(),
          });
        }

        // Load customer's unpaid bills for FIFO settlement (plus explicit target bill as backup)
        const billDocsByRefPath = new Map<string, (typeof custSnap.docs)[number]>();
        if (isValidNepaliMobile(customerMobile)) {
          const custBillsSnap = await getDocs(
            query(
              collection(db, 'shops', shopDocId, 'bills'),
              where('ownerUid', '==', ownerUid),
              where('customerMobile', '==', customerMobile),
              limit(100)
            )
          );
          for (const d of custBillsSnap.docs) {
            billDocsByRefPath.set(d.ref.path, d);
          }
        }
        if (linkedBillId || linkedBillNo) {
          const billQuery = linkedBillId
            ? query(
                collection(db, 'shops', shopDocId, 'bills'),
                where('ownerUid', '==', ownerUid),
                where('localId', '==', linkedBillId),
                limit(1)
              )
            : query(
                collection(db, 'shops', shopDocId, 'bills'),
                where('ownerUid', '==', ownerUid),
                where('billNo', '==', linkedBillNo),
                limit(1)
              );
          const billSnap = await getDocs(billQuery);
          for (const d of billSnap.docs) {
            billDocsByRefPath.set(d.ref.path, d);
          }
        }

        const candidateBills = Array.from(billDocsByRefPath.values()).map((bDoc, idx) => {
          const bd = bDoc.data();
          const mapped = mapBillDoc(bd, idx + 1, params.localShopId);
          return { ...mapped, ref: bDoc.ref, rawPaidPaymentType: bd.paidPaymentType };
        });

        const { allocations } = allocateJamaToBills({
          bills: candidateBills,
          amountPaisa,
          targetBillId: linkedBillId,
          targetBillNo: linkedBillNo,
        });

        for (const alloc of allocations) {
          const existingPaidType = alloc.bill.rawPaidPaymentType;
          batch.update(alloc.bill.ref, {
            paidPaisa: alloc.nextPaidPaisa,
            duePaisa: alloc.nextDuePaisa,
            paidPaymentType:
              existingPaidType === 'eSewa' || existingPaidType === 'Khalti' || existingPaidType === 'Cash'
                ? existingPaidType
                : paymentType,
            updatedAt: serverTimestamp(),
          });
        }

        const primaryBill = allocations[0]?.bill ?? null;
        const entryBillId =
          primaryBill && primaryBill.id > 0 ? Math.trunc(primaryBill.id) : linkedBillId;
        const entryBillNo = primaryBill?.billNo ? clip(primaryBill.billNo, 48) : linkedBillNo;

        batch.set(doc(db, 'shops', shopDocId, 'udhaarEntries', safeId('entry', op.clientUuid)), {
          ownerUid,
          localId: makeNumericId(),
          customerId: Math.trunc(custLocalId),
          ...(entryBillId ? { billId: entryBillId } : {}),
          ...(entryBillNo ? { billNo: entryBillNo } : {}),
          type: 'jama',
          amountPaisa,
          paymentType,
          note: note || (entryBillNo ? `Payment for Bill #${entryBillNo}` : 'Jama repayment'),
          nptDate: op.nptDate,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
        results.push({ clientUuid: op.clientUuid, opType: op.opType, status: 'synced' });
      }
    } catch (err) {
      results.push({
        clientUuid: op.clientUuid,
        opType: op.opType,
        status: 'error',
        error: err instanceof Error ? err.message : 'Sync failed',
      });
    }
  }

  return results;
}

export async function updateCloudShopDetails(
  shopDocId: string,
  patch: Partial<Pick<ShopDTO, 'name' | 'address' | 'phone' | 'pan' | 'language'>>
): Promise<void> {
  const path = `shops/${shopDocId}`;
  try {
    const updatePayload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.name !== undefined) updatePayload.name = clip(patch.name, 160) || 'My Shop';
    if (patch.address !== undefined) updatePayload.address = clip(patch.address, 240);
    if (patch.phone !== undefined) updatePayload.phone = clip(patch.phone, 32);
    if (patch.pan !== undefined) updatePayload.pan = clip(patch.pan, 32);
    if (patch.language !== undefined) updatePayload.language = patch.language === 'en' ? 'en' : 'ne';
    await updateDoc(doc(db, 'shops', shopDocId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudProduct(
  shopDocId: string,
  ownerUid: string,
  localProductId: number,
  patch: {
    name?: string;
    company?: string;
    sku?: string;
    costPrice?: number;
    sellPrice?: number;
    lowStockLimit?: number;
    unit?: ProductUnit;
    isActive?: boolean;
  }
): Promise<void> {
  const colPath = `shops/${shopDocId}/products`;
  try {
    const qSnap = await getDocs(
      query(
        collection(db, 'shops', shopDocId, 'products'),
        where('ownerUid', '==', ownerUid),
        where('localId', '==', localProductId),
        limit(1)
      )
    );
    if (qSnap.empty) throw new Error('Product not found in cloud.');
    const updatePayload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.name !== undefined) updatePayload.name = clip(patch.name, 160) || 'Product';
    if (patch.company !== undefined) updatePayload.company = clip(patch.company, 100);
    if (patch.sku !== undefined && patch.sku.trim()) updatePayload.sku = clip(normalizeSku(patch.sku), 64);
    if (patch.costPrice !== undefined) updatePayload.costPricePaisa = rupeesToPaisa(patch.costPrice);
    if (patch.sellPrice !== undefined) updatePayload.sellPricePaisa = rupeesToPaisa(patch.sellPrice);
    if (patch.lowStockLimit !== undefined) updatePayload.lowStockLimit = Math.max(0, Number(patch.lowStockLimit));
    if (patch.unit !== undefined) updatePayload.unit = patch.unit;
    if (patch.isActive !== undefined) updatePayload.isActive = Boolean(patch.isActive);
    await updateDoc(qSnap.docs[0].ref, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, colPath);
  }
}

export async function cancelCloudBill(
  shopDocId: string,
  ownerUid: string,
  bill: BillDTO,
  reason: string
): Promise<BillDTO> {
  const colPath = `shops/${shopDocId}/bills`;
  try {
    const qSnap = await getDocs(
      query(
        collection(db, 'shops', shopDocId, 'bills'),
        where('ownerUid', '==', ownerUid),
        where('localId', '==', bill.id),
        limit(1)
      )
    );
    if (qSnap.empty) throw new Error('Bill not found in cloud.');
    const bDoc = qSnap.docs[0];
    const batch = writeBatch(db);
    batch.update(bDoc.ref, {
      isCancelled: true,
      cancelReason: clip(reason, 240) || 'Cancelled',
      updatedAt: serverTimestamp(),
    });

    // Restore stock for each item
    for (const it of bill.items ?? []) {
      const pSnap = await getDocs(
        query(
          collection(db, 'shops', shopDocId, 'products'),
          where('ownerUid', '==', ownerUid),
          where('localId', '==', it.productId),
          limit(1)
        )
      );
      if (!pSnap.empty) {
        const nextStock = Number((Number(pSnap.docs[0].data().stock ?? 0) + Number(it.qty)).toFixed(3));
        batch.update(pSnap.docs[0].ref, {
          stock: nextStock,
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    return { ...bill, isCancelled: true, cancelReason: clip(reason, 240) || 'Cancelled' };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, colPath);
  }
}

// ==================== SUPER ADMIN FIRESTORE OPERATIONS ====================

export interface CloudAdminShopDTO extends AdminShopDTO {
  docId: string;
  ownerEmail: string;
  claimed: boolean;
}

export async function adminListCloudShops(): Promise<{
  shops: CloudAdminShopDTO[];
  platformSummary: AdminPlatformSummaryDTO;
}> {
  const today = getNptDateString();
  const month = getNptMonthString();

  let shopsSnap;
  try {
    shopsSnap = await getDocs(query(collection(db, 'shops'), limit(100)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'shops');
  }

  let todaySaleAll = 0;
  let monthSaleAll = 0;
  let monthProfitAll = 0;
  let totalUdhaarAll = 0;
  let activeShops = 0;

  const shops: CloudAdminShopDTO[] = await Promise.all(
    shopsSnap.docs.map(async (sDoc) => {
      const d = sDoc.data();
      const docId = sDoc.id;
      const mapped = mapShopDoc(docId, d);
      const isExpired = isShopPlanExpired(mapped.planExpiry, today);
      if (mapped.isActive && !isExpired) activeShops += 1;

      const [prodSnap, billSnap, custSnap, entrySnap] = await Promise.all([
        getDocs(query(collection(db, 'shops', docId, 'products'), limit(200))),
        getDocs(query(collection(db, 'shops', docId, 'bills'), limit(200))),
        getDocs(query(collection(db, 'shops', docId, 'customers'), limit(200))),
        getDocs(query(collection(db, 'shops', docId, 'udhaarEntries'), limit(200))),
      ]);

      const activeProds = prodSnap.docs.filter((p) => p.data().isActive !== false);
      const lowStockCount = activeProds.filter(
        (p) => Number(p.data().stock ?? 0) <= Number(p.data().lowStockLimit ?? 5)
      ).length;

      let todaySale = 0;
      let monthSale = 0;
      let monthProfit = 0;
      for (const b of billSnap.docs) {
        const bd = b.data();
        if (bd.isCancelled) continue;
        const bDate = String(bd.nptDate ?? '');
        const total = Number(bd.totalPaisa ?? 0);
        const received =
          typeof bd.paidPaisa === 'number'
            ? Math.min(total, Math.max(0, Number(bd.paidPaisa)))
            : bd.paymentType === 'Udhaar'
              ? 0
              : total;
        const profit = Number(bd.profitPaisa ?? 0);
        if (bDate === today) todaySale += received;
        if (bDate.slice(0, 7) === month) {
          monthSale += received;
          monthProfit += profit;
        }
      }

      const customers: LocalCustomerRecord[] = custSnap.docs.map((c, idx) => ({
        id: Number(c.data().localId ?? idx + 1),
        name: String(c.data().name ?? ''),
        mobile: String(c.data().mobile ?? ''),
      }));
      const entries: LocalUdhaarEntryRecord[] = entrySnap.docs.map((e, idx) => ({
        id: Number(e.data().localId ?? idx + 1),
        customerId: Number(e.data().customerId ?? 0),
        billId: typeof e.data().billId === 'number' ? e.data().billId : null,
        billNo: e.data().billNo ? String(e.data().billNo) : null,
        type: e.data().type === 'jama' ? 'jama' : 'liya',
        amountPaisa: Number(e.data().amountPaisa ?? 0),
        paymentType: (e.data().paymentType as PaymentType) || 'Udhaar',
        note: String(e.data().note ?? ''),
        nptDate: String(e.data().nptDate ?? today),
        createdAt: toIsoString(e.data().createdAt),
      }));
      const { totalOutstandingPaisa } = computeLocalUdhaarSummary({ customers, udhaarEntries: entries });

      todaySaleAll += todaySale;
      monthSaleAll += monthSale;
      monthProfitAll += monthProfit;
      totalUdhaarAll += totalOutstandingPaisa;

      return {
        id: mapped.id,
        docId,
        name: mapped.name,
        address: mapped.address,
        phone: mapped.phone,
        pan: mapped.pan,
        plan: mapped.plan,
        planExpiry: mapped.planExpiry,
        isActive: mapped.isActive,
        isExpired,
        ownerMobile: String(d.ownerMobile ?? ''),
        ownerName: String(d.ownerName ?? ''),
        ownerEmail: String(d.ownerEmail ?? ''),
        claimed: d.claimed !== false,
        productCount: activeProds.length,
        lowStockCount,
        billCount: billSnap.size,
        todaySalePaisa: todaySale,
        monthSalePaisa: monthSale,
        monthProfitPaisa: monthProfit,
        udhaarOutstandingPaisa: totalOutstandingPaisa,
        createdAt: toIsoString(d.createdAt),
      };
    })
  );

  shops.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  return {
    shops,
    platformSummary: {
      totalShops: shops.length,
      activeShops,
      todaySalePaisa: todaySaleAll,
      monthSalePaisa: monthSaleAll,
      monthProfitPaisa: monthProfitAll,
      totalUdhaarOutstandingPaisa: totalUdhaarAll,
      nptDate: today,
      nptMonth: month,
    },
  };
}

export async function adminEnableCloudMobileLogin(
  mobile: string,
  password: string
): Promise<{ uid: string; email: string }> {
  const { uid, email } = await createMobileAccountWithoutSwitching(mobile, password);
  const path = `admins/${uid}`;
  try {
    await setDoc(doc(db, 'admins', uid), {
      uid,
      email: clip(email, 160).toLowerCase(),
      createdAt: serverTimestamp(),
    });
    return { uid, email };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminCreateCloudShop(
  adminUid: string,
  payload: {
    name: string;
    address: string;
    phone: string;
    pan: string;
    plan: ShopPlan;
    planExpiry: string;
    ownerName: string;
    ownerMobile: string;
    ownerEmail: string;
    ownerPassword?: string;
  }
): Promise<string> {
  const ownerEmail = clip(payload.ownerEmail, 160).toLowerCase();
  const rawPassword = payload.ownerPassword ?? '';
  if (!ownerEmail && rawPassword.length < 6) {
    throw new Error('Enter either Owner Google Email or a Mobile Login Password (min 6 characters).');
  }

  let ownerUid = adminUid;
  let claimed = false;

  if (rawPassword) {
    const mobileAccount = await createMobileAccountWithoutSwitching(payload.ownerMobile, rawPassword);
    ownerUid = mobileAccount.uid;
    claimed = true;
  }

  const localShopId = makeNumericId();
  const docId = safeId('shop', localShopId);
  const path = `shops/${docId}`;
  try {
    await setDoc(doc(db, 'shops', docId), {
      ownerUid,
      localShopId,
      name: clip(payload.name, 160) || 'New Shop',
      address: clip(payload.address, 240),
      phone: clip(payload.phone || payload.ownerMobile, 32),
      pan: clip(payload.pan, 32),
      plan: payload.plan,
      planExpiry: payload.planExpiry,
      isActive: true,
      language: 'ne',
      ownerName: clip(payload.ownerName, 120),
      ownerMobile: clip(normalizeNepaliMobile(payload.ownerMobile) || payload.ownerMobile, 32),
      ownerEmail,
      claimed,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminUpdateCloudShop(
  shopDocId: string,
  patch: Partial<{ plan: ShopPlan; planExpiry: string; isActive: boolean; ownerEmail: string }>
): Promise<void> {
  const path = `shops/${shopDocId}`;
  try {
    const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.plan !== undefined) data.plan = patch.plan;
    if (patch.planExpiry !== undefined) data.planExpiry = patch.planExpiry;
    if (patch.isActive !== undefined) data.isActive = Boolean(patch.isActive);
    if (patch.ownerEmail !== undefined) data.ownerEmail = clip(patch.ownerEmail, 160).toLowerCase();
    await updateDoc(doc(db, 'shops', shopDocId), data);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminInspectCloudShop(params: {
  shopDocId: string;
  localShopId: number;
  dateStr: string;
  monthStr: string;
}): Promise<{
  overview: AdminShopOverviewDTO;
  products: ProductDTO[];
  bills: BillDTO[];
  udhaar: { totalOutstandingPaisa: number; customers: CustomerSummaryDTO[] };
  customersRaw: LocalCustomerRecord[];
  entriesRaw: LocalUdhaarEntryRecord[];
}> {
  const { shop, snapshot } = await pullCloudShopSnapshot({
    shopDocId: params.shopDocId,
    ownerUid: '',
    localShopId: params.localShopId,
    isAdmin: true,
  });

  const daily = computeLocalDailyReport({
    nptDate: params.dateStr,
    bills: snapshot.bills,
    customers: snapshot.customers,
    udhaarEntries: snapshot.udhaarEntries,
  });
  const monthly = computeLocalMonthlyReport({
    nptMonth: params.monthStr,
    bills: snapshot.bills,
    customers: snapshot.customers,
    udhaarEntries: snapshot.udhaarEntries,
  });
  const udhaar = computeLocalUdhaarSummary({
    customers: snapshot.customers,
    udhaarEntries: snapshot.udhaarEntries,
  });

  return {
    overview: {
      shop,
      dailySummary: {
        nptDate: daily.nptDate,
        billCount: daily.billCount,
        totalSalePaisa: daily.totalSalePaisa,
        totalProfitPaisa: daily.totalProfitPaisa,
        split: daily.split,
        totalUdhaarOutstandingPaisa: daily.totalUdhaarOutstandingPaisa,
        jamaTodayPaisa: daily.jamaTodayPaisa,
      },
      monthlySummary: monthly,
      lowStockProducts: snapshot.products.filter((p) => p.isActive && p.stock <= p.lowStockLimit),
    },
    products: snapshot.products,
    bills: snapshot.bills,
    udhaar,
    customersRaw: snapshot.customers,
    entriesRaw: snapshot.udhaarEntries,
  };
}

export function getCloudCustomerHistoryFromRaw(
  customerId: number,
  customers: LocalCustomerRecord[],
  entries: LocalUdhaarEntryRecord[]
): {
  customer: { id: number; name: string; mobile: string; balancePaisa: number };
  entries: UdhaarEntryDTO[];
} | null {
  return computeLocalCustomerHistory({ customerId, customers, udhaarEntries: entries });
}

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
  where,
  writeBatch,
} from 'firebase/firestore';
import type { BillDTO, ProductDTO, ShopDTO } from './api';
import { db, handleFirestoreError, OperationType, BOOTSTRAP_ADMIN_EMAIL } from './firebase';
import type { ShopOfflineSnapshot } from './offlineDb';
import { getNptDateOffsetString } from './timezone';

function clip(str: string | null | undefined, max: number): string {
  return (str ?? '').trim().slice(0, max);
}

function shopDocIdFor(uid: string, localShopId: number): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'user';
  return `shop_${safeUid}_${Math.max(1, Math.trunc(localShopId))}`;
}

export async function ensureCloudUserProfile(
  user: User,
  activeShopId?: string
): Promise<void> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const isAdminEmail =
    Boolean(user.emailVerified) &&
    user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    const displayName = clip(user.displayName || user.email || 'Shopkeeper', 120) || 'Shopkeeper';

    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName,
        role: isAdminEmail ? 'admin' : 'owner',
        ...(activeShopId ? { activeShopId: clip(activeShopId, 128) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        userRef,
        {
          displayName,
          ...(activeShopId ? { activeShopId: clip(activeShopId, 128) } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  const privatePath = `users/${uid}/private/info`;
  try {
    const privRef = doc(db, 'users', uid, 'private', 'info');
    const privSnap = await getDoc(privRef);
    const email = clip(user.email || '', 160);
    if (!privSnap.exists()) {
      await setDoc(privRef, {
        uid,
        email,
        mobile: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        privRef,
        {
          email,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function pushShopWorkspaceToCloud(params: {
  user: User;
  shop: ShopDTO;
  snapshot: ShopOfflineSnapshot;
}): Promise<{ shopDocId: string; syncedProducts: number; syncedBills: number }> {
  const { user, shop, snapshot } = params;
  const uid = user.uid;
  const shopDocId = shopDocIdFor(uid, shop.id);

  await ensureCloudUserProfile(user, shopDocId);

  const shopPath = `shops/${shopDocId}`;
  try {
    const shopRef = doc(db, 'shops', shopDocId);
    const existingShop = await getDoc(shopRef);

    if (!existingShop.exists()) {
      await setDoc(shopRef, {
        ownerUid: uid,
        localShopId: shop.id,
        name: clip(shop.name, 160) || 'My Shop',
        address: clip(shop.address, 240),
        phone: clip(shop.phone, 32),
        pan: clip(shop.pan, 32),
        plan: shop.plan,
        planExpiry: shop.planExpiry || getNptDateOffsetString(30),
        isActive: Boolean(shop.isActive),
        language: shop.language,
        ownerName: clip(user.displayName || shop.name, 120),
        ownerMobile: clip(shop.phone, 32),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        shopRef,
        {
          localShopId: shop.id,
          name: clip(shop.name, 160) || 'My Shop',
          address: clip(shop.address, 240),
          phone: clip(shop.phone, 32),
          pan: clip(shop.pan, 32),
          language: shop.language,
          ownerName: clip(user.displayName || shop.name, 120),
          ownerMobile: clip(shop.phone, 32),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, shopPath);
  }

  // Sync Products (only positive/synced or temp IDs sanitized into valid IDs)
  const productsColPath = `shops/${shopDocId}/products`;
  let syncedProducts = 0;
  for (const p of snapshot.products.slice(0, 200)) {
    const prodId = `prod_${String(p.id).replace('-', 'n')}`;
    const prodRef = doc(db, 'shops', shopDocId, 'products', prodId);
    try {
      const prev = await getDoc(prodRef);
      const base = {
        localId: Math.trunc(p.id),
        name: clip(p.name, 160) || 'Product',
        company: clip(p.company, 100),
        sku: clip(p.sku, 64) || `SKU-${Math.abs(p.id)}`,
        costPricePaisa: Math.max(0, Math.round(p.costPricePaisa)),
        sellPricePaisa: Math.max(0, Math.round(p.sellPricePaisa)),
        stock: Math.max(0, Number(p.stock)),
        lowStockLimit: Math.max(0, Number(p.lowStockLimit)),
        unit: p.unit,
        isActive: Boolean(p.isActive),
        updatedAt: serverTimestamp(),
      };
      if (!prev.exists()) {
        await setDoc(prodRef, {
          ownerUid: uid,
          ...base,
          createdAt: serverTimestamp(),
        });
      } else {
        await setDoc(prodRef, base, { merge: true });
      }
      syncedProducts += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${productsColPath}/${prodId}`);
    }
  }

  // Sync Bills & Bill Items (using atomic writeBatch for new bills so existsAfter passes)
  const billsColPath = `shops/${shopDocId}/bills`;
  let syncedBills = 0;
  for (const b of snapshot.bills.slice(0, 100)) {
    const billId = `bill_${String(b.id).replace('-', 'n')}`;
    const billRef = doc(db, 'shops', shopDocId, 'bills', billId);
    try {
      const prev = await getDoc(billRef);
      if (!prev.exists()) {
        const batch = writeBatch(db);
        batch.set(billRef, {
          ownerUid: uid,
          localId: Math.trunc(b.id),
          billNo: clip(b.billNo, 48) || String(b.id),
          nptDate: clip(b.nptDate, 10),
          customerName: clip(b.customerName, 120),
          customerMobile: clip(b.customerMobile, 32),
          paymentType: b.paymentType,
          recordType: b.recordType === 'record' ? 'record' : 'bill',
          totalPaisa: Math.max(0, Math.round(b.totalPaisa)),
          profitPaisa: Math.round(b.profitPaisa),
          isCancelled: Boolean(b.isCancelled),
          cancelReason: clip(b.cancelReason, 240),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        for (let idx = 0; idx < (b.items ?? []).length; idx++) {
          const it = b.items![idx];
          const itemRef = doc(db, 'shops', shopDocId, 'bills', billId, 'items', `item_${idx + 1}`);
          batch.set(itemRef, {
            ownerUid: uid,
            productId: Math.trunc(it.productId),
            productName: clip(it.productName, 160) || 'Item',
            unit:
              it.unit === 'kg' || it.unit === 'litre' || it.unit === 'packet' ? it.unit : 'piece',
            qty: Number(it.qty) > 0 ? Number(it.qty) : 1,
            ratePaisa: Math.max(0, Math.round(it.ratePaisa)),
            costRatePaisa: Math.max(0, Math.round(it.costRatePaisa)),
            amountPaisa: Math.max(0, Math.round(it.amountPaisa)),
            profitPaisa: Math.round(it.profitPaisa),
            createdAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } else if (b.isCancelled && !prev.data()?.isCancelled) {
        await setDoc(
          billRef,
          {
            isCancelled: true,
            cancelReason: clip(b.cancelReason, 240) || 'Cancelled',
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
      syncedBills += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${billsColPath}/${billId}`);
    }
  }

  // Sync Customers & Udhaar Entries (append-only for entries)
  const balanceByCustId = new Map<number, number>();
  const lastDateByCustId = new Map<number, string>();
  for (const e of snapshot.udhaarEntries) {
    const prevBal = balanceByCustId.get(e.customerId) ?? 0;
    balanceByCustId.set(
      e.customerId,
      e.type === 'liya' ? prevBal + e.amountPaisa : prevBal - e.amountPaisa
    );
    const prevDate = lastDateByCustId.get(e.customerId) ?? '';
    if (e.nptDate > prevDate) lastDateByCustId.set(e.customerId, e.nptDate);
  }

  for (const c of snapshot.customers.slice(0, 200)) {
    const custId = `cust_${String(c.id).replace('-', 'n')}`;
    const custRef = doc(db, 'shops', shopDocId, 'customers', custId);
    try {
      const prev = await getDoc(custRef);
      const base = {
        localId: Math.trunc(c.id),
        name: clip(c.name, 120) || 'Customer',
        mobile: clip(c.mobile, 32),
        balancePaisa: Math.round(balanceByCustId.get(c.id) ?? 0),
        lastEntryDate: clip(lastDateByCustId.get(c.id) ?? '', 10),
        updatedAt: serverTimestamp(),
      };
      if (!prev.exists()) {
        await setDoc(custRef, {
          ownerUid: uid,
          ...base,
          createdAt: serverTimestamp(),
        });
      } else {
        await setDoc(custRef, base, { merge: true });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `shops/${shopDocId}/customers/${custId}`);
    }
  }

  for (const e of snapshot.udhaarEntries.slice(0, 200)) {
    const entryId = `entry_${String(e.id).replace('-', 'n')}`;
    const entryRef = doc(db, 'shops', shopDocId, 'udhaarEntries', entryId);
    try {
      const prev = await getDoc(entryRef);
      if (!prev.exists()) {
        await setDoc(entryRef, {
          ownerUid: uid,
          localId: Math.trunc(e.id),
          customerId: Math.trunc(e.customerId),
          ...(e.billId !== null && e.billId !== undefined ? { billId: Math.trunc(e.billId) } : {}),
          ...(e.billNo ? { billNo: clip(e.billNo, 48) } : {}),
          type: e.type,
          amountPaisa: Math.max(1, Math.round(e.amountPaisa)),
          paymentType: e.paymentType,
          note: clip(e.note, 240),
          nptDate: clip(e.nptDate, 10),
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `shops/${shopDocId}/udhaarEntries/${entryId}`);
    }
  }

  return { shopDocId, syncedProducts, syncedBills };
}

export async function pullCloudShopSummary(uid: string): Promise<{
  shopDocId: string;
  shop: Partial<ShopDTO>;
  products: ProductDTO[];
  bills: BillDTO[];
} | null> {
  try {
    const q = query(collection(db, 'shops'), where('ownerUid', '==', uid), limit(5));
    const snap = await getDocs(q);
    if (snap.empty) return null;

    const shopDoc = snap.docs[0];
    const d = shopDoc.data();
    const shopDocId = shopDoc.id;

    const [prodSnap, billSnap] = await Promise.all([
      getDocs(query(collection(db, 'shops', shopDocId, 'products'), where('ownerUid', '==', uid), limit(200))),
      getDocs(query(collection(db, 'shops', shopDocId, 'bills'), where('ownerUid', '==', uid), limit(100))),
    ]);

    const products: ProductDTO[] = prodSnap.docs.map((pDoc, i) => {
      const pd = pDoc.data();
      const stock = Number(pd.stock ?? 0);
      const lowStockLimit = Number(pd.lowStockLimit ?? 5);
      return {
        id: Number(pd.localId ?? i + 1),
        shopId: Number(d.localShopId ?? 1),
        name: String(pd.name ?? ''),
        company: String(pd.company ?? ''),
        sku: String(pd.sku ?? ''),
        photo: null,
        costPricePaisa: Number(pd.costPricePaisa ?? 0),
        sellPricePaisa: Number(pd.sellPricePaisa ?? 0),
        stock,
        lowStockLimit,
        unit: (pd.unit as ProductDTO['unit']) || 'piece',
        isActive: Boolean(pd.isActive ?? true),
        isLowStock: stock <= lowStockLimit,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    });

    const bills: BillDTO[] = billSnap.docs.map((bDoc, i) => {
      const bd = bDoc.data();
      return {
        id: Number(bd.localId ?? i + 1),
        shopId: Number(d.localShopId ?? 1),
        billNo: String(bd.billNo ?? ''),
        nptDate: String(bd.nptDate ?? ''),
        customerId: null,
        customerName: String(bd.customerName ?? ''),
        customerMobile: String(bd.customerMobile ?? ''),
        paymentType: (bd.paymentType as BillDTO['paymentType']) || 'Cash',
        recordType: bd.recordType === 'record' ? 'record' : 'bill',
        totalPaisa: Number(bd.totalPaisa ?? 0),
        profitPaisa: Number(bd.profitPaisa ?? 0),
        createdAt: new Date().toISOString(),
        isCancelled: Boolean(bd.isCancelled),
        cancelReason: String(bd.cancelReason ?? ''),
      };
    });

    return {
      shopDocId,
      shop: {
        id: Number(d.localShopId ?? 1),
        name: String(d.name ?? ''),
        address: String(d.address ?? ''),
        phone: String(d.phone ?? ''),
        pan: String(d.pan ?? ''),
        plan: (d.plan as ShopDTO['plan']) || 'Demo',
        planExpiry: String(d.planExpiry ?? ''),
        isActive: Boolean(d.isActive ?? true),
        language: (d.language as ShopDTO['language']) || 'ne',
      },
      products,
      bills,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'shops');
  }
}

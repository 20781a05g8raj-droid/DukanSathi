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
  normalizeProductUnit,
  normalizeSku,
  type BillRecordType,
  type PaymentType,
  type ProductUnit,
  type ShopPlan,
} from './businessRules';
import {
  authEmailToMobile,
  BOOTSTRAP_ADMIN_EMAIL,
  type CloudAuthUser,
  createMobileAccountWithoutSwitching,
  isAuthorizedCloudUser,
  isMobileAuthUser,
  SUPER_ADMIN_MOBILE_ID,
  supabase,
} from './supabase';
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

let lastGeneratedId = 0;
function makeNumericId(): number {
  const now = Math.floor(Date.now() % 1_000_000_000) * 1000 + Math.floor(Math.random() * 1000);
  if (now <= lastGeneratedId) {
    lastGeneratedId += 1;
    return lastGeneratedId;
  }
  lastGeneratedId = now;
  return now;
}

function isoDate(val: unknown): string {
  if (typeof val === 'string' && val.length >= 10) return val.slice(0, 10);
  return getNptDateString();
}

function isoTime(val: unknown): string {
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function mapShopRow(row: Record<string, unknown>): ShopDTO {
  const plan = (['Demo', 'Basic', 'Standard'].includes(String(row.plan))
    ? row.plan
    : 'Demo') as ShopPlan;
  return {
    id: Math.max(1, Math.trunc(Number(row.local_shop_id ?? 1))),
    name: String(row.name ?? 'My Shop'),
    address: String(row.address ?? ''),
    phone: String(row.phone ?? ''),
    pan: String(row.pan ?? ''),
    logo: typeof row.logo_url === 'string' && row.logo_url ? row.logo_url : null,
    plan,
    planExpiry: isoDate(row.plan_expiry ?? getNptDateOffsetString(30)),
    isActive: row.is_active !== false,
    language: row.language === 'en' ? 'en' : 'ne',
  };
}

function mapProductRow(row: Record<string, unknown>, localShopId: number): ProductDTO {
  const stock = Number(row.stock ?? 0);
  const lowStockLimit = Number(row.low_stock_limit ?? 5);
  const unit = normalizeProductUnit(row.unit);
  return {
    id: Math.trunc(Number(row.local_id ?? 0)),
    shopId: localShopId,
    name: String(row.name ?? ''),
    company: String(row.company ?? ''),
    sku: String(row.sku ?? ''),
    photo: typeof row.photo_url === 'string' && row.photo_url ? row.photo_url : null,
    costPricePaisa: Math.max(0, Math.round(Number(row.cost_price_paisa ?? 0))),
    sellPricePaisa: Math.max(0, Math.round(Number(row.sell_price_paisa ?? 0))),
    stock,
    lowStockLimit,
    unit,
    isActive: row.is_active !== false,
    isLowStock: stock <= lowStockLimit,
    createdAt: isoTime(row.created_at),
    updatedAt: isoTime(row.updated_at),
  };
}

function mapBillRow(row: Record<string, unknown>, localShopId: number): BillDTO {
  const paymentType = (['Cash', 'eSewa', 'Khalti', 'Udhaar'].includes(String(row.payment_type))
    ? row.payment_type
    : 'Cash') as PaymentType;
  const recordType: BillRecordType = row.record_type === 'record' ? 'record' : 'bill';
  const totalPaisa = Math.max(0, Math.round(Number(row.total_paisa ?? 0)));
  const rawPaid = row.paid_paisa;
  const paidPaisa =
    typeof rawPaid === 'number' && Number.isFinite(rawPaid)
      ? Math.min(totalPaisa, Math.max(0, Math.round(rawPaid)))
      : paymentType === 'Udhaar'
        ? 0
        : totalPaisa;
  const rawDue = row.due_paisa;
  const duePaisa =
    typeof rawDue === 'number' && Number.isFinite(rawDue)
      ? Math.min(totalPaisa, Math.max(0, Math.round(rawDue)))
      : Math.max(0, totalPaisa - paidPaisa);
  const paidPaymentType: Exclude<PaymentType, 'Udhaar'> | undefined =
    row.paid_payment_type === 'eSewa' || row.paid_payment_type === 'Khalti' || row.paid_payment_type === 'Cash'
      ? row.paid_payment_type
      : undefined;
  return {
    id: Math.trunc(Number(row.local_id ?? 0)),
    shopId: localShopId,
    billNo: String(row.bill_no ?? ''),
    nptDate: isoDate(row.npt_date),
    customerId:
      typeof row.customer_local_id === 'number' && Number.isFinite(row.customer_local_id)
        ? Math.trunc(row.customer_local_id)
        : null,
    customerName: String(row.customer_name ?? ''),
    customerMobile: String(row.customer_mobile ?? ''),
    paymentType,
    recordType,
    totalPaisa,
    paidPaisa,
    duePaisa,
    ...(paidPaymentType ? { paidPaymentType } : {}),
    profitPaisa: Math.round(Number(row.profit_paisa ?? 0)),
    createdAt: isoTime(row.created_at),
    isCancelled: Boolean(row.is_cancelled),
    cancelReason: String(row.cancel_reason ?? ''),
    cancelledAt: row.cancelled_at ? isoTime(row.cancelled_at) : null,
  };
}

export function isBootstrapAdminUser(user: CloudAuthUser | null): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return user.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
}

export async function isCloudAdminUser(user: CloudAuthUser): Promise<boolean> {
  if (isBootstrapAdminUser(user)) return true;
  const { data } = await supabase
    .from('admins')
    .select('uid')
    .eq('uid', user.uid)
    .maybeSingle();
  return Boolean(data?.uid);
}

export async function ensureCloudAdminRecord(user: CloudAuthUser): Promise<void> {
  if (!user.emailVerified || !user.email) return;
  const { error } = await supabase.from('admins').upsert(
    {
      uid: user.uid,
      email: clip(user.email, 160).toLowerCase(),
    },
    { onConflict: 'uid' }
  );
  if (error) throw new Error(error.message);
}

async function ensureProfileRow(
  user: CloudAuthUser,
  role: 'admin' | 'owner',
  activeShopId?: string,
  mobileOverride?: string,
  displayNameOverride?: string
): Promise<void> {
  const email = clip(user.email ?? '', 160).toLowerCase();
  const aliasMobile = authEmailToMobile(email);
  const mobile = clip(mobileOverride || aliasMobile, 32);
  const displayName =
    clip(displayNameOverride || user.displayName || (aliasMobile ? `Shop ${aliasMobile}` : email) || 'Shopkeeper', 120) ||
    'Shopkeeper';

  const { data: existing } = await supabase
    .from('profiles')
    .select('uid, role')
    .eq('uid', user.uid)
    .maybeSingle();

  if (!existing) {
    const { error } = await supabase.from('profiles').insert({
      uid: user.uid,
      display_name: displayName,
      email,
      mobile,
      role,
      ...(activeShopId ? { active_shop_id: activeShopId } : {}),
    });
    if (error && !error.message.toLowerCase().includes('duplicate')) {
      throw new Error(error.message);
    }
  } else {
    const patch: Record<string, unknown> = {
      display_name: displayName,
      email,
    };
    if (mobile) patch.mobile = mobile;
    if (activeShopId) patch.active_shop_id = activeShopId;
    if (role === 'admin' && existing.role !== 'admin') {
      // Only bootstrap/existing admins can satisfy RLS for role='admin'
      patch.role = 'admin';
    }
    const { error } = await supabase.from('profiles').update(patch).eq('uid', user.uid);
    if (error) throw new Error(error.message);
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
  cloudUser: CloudAuthUser,
  options?: { preferMode?: 'shop' | 'admin'; shopNameHint?: string; ownerNameHint?: string }
): Promise<ResolvedCloudSession> {
  if (!isAuthorizedCloudUser(cloudUser)) {
    throw new Error('Please sign in with a verified Google account or a 10-digit Mobile + Password login.');
  }

  const isMobileLogin = isMobileAuthUser(cloudUser);
  const mobileFromAlias = authEmailToMobile(cloudUser.email);

  const isAdmin = await isCloudAdminUser(cloudUser);
  if (isAdmin && options?.preferMode !== 'shop') {
    if (cloudUser.emailVerified) {
      await ensureCloudAdminRecord(cloudUser).catch(() => {});
    }
    await ensureProfileRow(cloudUser, 'admin');
    return {
      user: {
        id: 1,
        shopId: null,
        name: clip(cloudUser.displayName || 'Raaz (Super Admin)', 120) || 'Raaz (Super Admin)',
        mobile: mobileFromAlias || SUPER_ADMIN_MOBILE_ID,
        role: 'admin',
      },
      shop: null,
      shopDocId: null,
      ownerUid: cloudUser.uid,
    };
  }

  if (options?.preferMode === 'admin' && !isAdmin) {
    if (isMobileLogin) {
      throw new Error(
        `Mobile ID ${mobileFromAlias || SUPER_ADMIN_MOBILE_ID} is not enabled for Super Admin yet. First sign in once with Google (${BOOTSTRAP_ADMIN_EMAIL}) and set your Mobile Login Password in Admin Panel → Account.`
      );
    }
    throw new Error(
      `This Google account (${cloudUser.email || 'unknown'}) is not authorized for Super Admin. Use ${BOOTSTRAP_ADMIN_EMAIL}.`
    );
  }

  const uid = cloudUser.uid;
  const email = clip(cloudUser.email || '', 160).toLowerCase();

  // Look up existing shop owned by this user
  const { data: ownedShops, error: ownedErr } = await supabase
    .from('shops')
    .select('*')
    .eq('owner_uid', uid)
    .order('created_at', { ascending: true })
    .limit(1);
  if (ownedErr) throw new Error(ownedErr.message);

  let shopRow = (ownedShops?.[0] as Record<string, unknown> | undefined) ?? null;

  // Claim a pre-created shop matching this Google email (if not yet owned)
  if (!shopRow && email && !isMobileLogin && cloudUser.emailVerified) {
    const { data: preCreated } = await supabase
      .from('shops')
      .select('*')
      .eq('owner_email', email)
      .eq('claimed', false)
      .limit(1);
    if (preCreated && preCreated[0]) {
      const candidate = preCreated[0] as Record<string, unknown>;
      const { data: updatedShop, error: claimErr } = await supabase
        .from('shops')
        .update({ owner_uid: uid, claimed: true })
        .eq('id', candidate.id)
        .select('*')
        .single();
      if (!claimErr && updatedShop) {
        shopRow = updatedShop as Record<string, unknown>;
      }
    }
  }

  // Create a fresh shop for first-time sign-ups (starts PENDING until Super Admin approves)
  let isNewlyCreated = false;
  if (!shopRow) {
    isNewlyCreated = true;
    const localShopId = makeNumericId();
    const defaultName =
      clip(options?.shopNameHint, 160) ||
      (isMobileLogin && mobileFromAlias
        ? `${mobileFromAlias} Shop`
        : cloudUser.displayName
          ? `${cloudUser.displayName}'s Shop`
          : 'My Shop');
    const defaultOwnerName =
      clip(options?.ownerNameHint, 120) ||
      clip(cloudUser.displayName || mobileFromAlias || 'Shop Owner', 120);

    const { data: created, error: createErr } = await supabase
      .from('shops')
      .insert({
        owner_uid: uid,
        local_shop_id: localShopId,
        name: defaultName,
        address: '',
        phone: mobileFromAlias,
        pan: '',
        plan: 'Demo',
        plan_expiry: getNptDateOffsetString(30),
        is_active: false,
        language: 'ne',
        owner_name: defaultOwnerName,
        owner_mobile: mobileFromAlias,
        owner_email: isMobileLogin ? '' : email,
        claimed: true,
      })
      .select('*')
      .single();
    if (createErr) throw new Error(createErr.message);
    shopRow = created as Record<string, unknown>;
  }

  const shopDocId = String(shopRow.id);
  const mappedShop = mapShopRow(shopRow);

  await ensureProfileRow(
    cloudUser,
    'owner',
    shopDocId,
    String(shopRow.owner_mobile ?? mobileFromAlias),
    String(shopRow.owner_name ?? cloudUser.displayName ?? '')
  );

  const today = getNptDateString();
  const isExpired = isShopPlanExpired(mappedShop.planExpiry, today);
  let blockedReason: string | undefined;
  if (!mappedShop.isActive) {
    blockedReason = isNewlyCreated
      ? 'Your shop request has been submitted and is pending Super Admin approval. Once approved, you can log in with your account.'
      : 'Your shop is awaiting Super Admin approval (or is currently paused). Please contact support to activate it.';
  } else if (isExpired) {
    blockedReason = `Your ${mappedShop.plan} plan expired on ${mappedShop.planExpiry}. Please contact support to renew.`;
  }

  return {
    user: {
      id: Math.max(1, mappedShop.id),
      shopId: mappedShop.id,
      name: String(shopRow.owner_name ?? cloudUser.displayName ?? 'Shop Owner'),
      mobile: String(shopRow.owner_mobile ?? mobileFromAlias),
      role: 'owner',
    },
    shop: mappedShop,
    shopDocId,
    ownerUid: uid,
    blockedReason,
  };
}

export async function fetchCloudBillItems(params: {
  shopDocId: string;
  ownerUid: string;
  billLocalId?: number;
  billNo?: string;
  isAdmin?: boolean;
}): Promise<BillItemDTO[]> {
  const { shopDocId, billLocalId, billNo } = params;
  const billQuery =
    typeof billLocalId === 'number' && Number.isFinite(billLocalId) && billLocalId > 0
      ? supabase.from('bills').select('id').eq('shop_id', shopDocId).eq('local_id', billLocalId).maybeSingle()
      : billNo
        ? supabase.from('bills').select('id').eq('shop_id', shopDocId).eq('bill_no', billNo).maybeSingle()
        : null;
  if (!billQuery) return [];
  const { data: bill } = await billQuery;
  if (!bill?.id) return [];

  const { data: items, error } = await supabase
    .from('bill_items')
    .select('*')
    .eq('bill_id', bill.id)
    .order('created_at', { ascending: true });
  if (error || !items) return [];

  return items.map((d, idx) => ({
    id: idx + 1,
    productId: Math.trunc(Number(d.product_local_id ?? 0)),
    productName: String(d.product_name ?? ''),
    unit: String(d.unit ?? 'piece'),
    qty: Number(d.qty ?? 0),
    ratePaisa: Math.round(Number(d.rate_paisa ?? 0)),
    costRatePaisa: Math.round(Number(d.cost_rate_paisa ?? 0)),
    amountPaisa: Math.round(Number(d.amount_paisa ?? 0)),
    profitPaisa: Math.round(Number(d.profit_paisa ?? 0)),
  }));
}

export async function pullCloudShopSnapshot(params: {
  shopDocId: string;
  ownerUid: string;
  localShopId: number;
  existingBills?: BillDTO[];
  isAdmin?: boolean;
}): Promise<{ shop: ShopDTO; snapshot: ShopOfflineSnapshot }> {
  const { shopDocId, localShopId } = params;

  let productsQuery = supabase
    .from('products')
    .select('*')
    .eq('shop_id', shopDocId)
    .order('created_at', { ascending: true })
    .limit(500);
  if (!params.isAdmin) {
    productsQuery = productsQuery.eq('is_active', true);
  }

  const [shopRes, prodRes, billRes, custRes, entryRes] = await Promise.all([
    supabase.from('shops').select('*').eq('id', shopDocId).single(),
    productsQuery,
    supabase
      .from('bills')
      .select('*, bill_items(*)')
      .eq('shop_id', shopDocId)
      .order('created_at', { ascending: false })
      .limit(500),
    supabase
      .from('customers')
      .select('*')
      .eq('shop_id', shopDocId)
      .order('created_at', { ascending: true })
      .limit(500),
    supabase
      .from('udhaar_entries')
      .select('*')
      .eq('shop_id', shopDocId)
      .order('created_at', { ascending: false })
      .limit(1000),
  ]);

  if (shopRes.error) throw new Error(shopRes.error.message);
  if (prodRes.error) throw new Error(prodRes.error.message);
  if (billRes.error) throw new Error(billRes.error.message);
  if (custRes.error) throw new Error(custRes.error.message);
  if (entryRes.error) throw new Error(entryRes.error.message);

  const shop = mapShopRow(shopRes.data as Record<string, unknown>);
  const products = (prodRes.data ?? []).map((row) =>
    mapProductRow(row as Record<string, unknown>, localShopId)
  );
  const customers: LocalCustomerRecord[] = (custRes.data ?? []).map((row) => ({
    id: Math.trunc(Number(row.local_id ?? 0)),
    shopId: localShopId,
    name: String(row.name ?? ''),
    mobile: String(row.mobile ?? ''),
    createdAt: isoTime(row.created_at),
  }));

  const bills: BillDTO[] = (billRes.data ?? []).map((row) => {
    const billObj = mapBillRow(row as Record<string, unknown>, localShopId);
    const rawItems = Array.isArray(row.bill_items)
      ? (row.bill_items as Array<Record<string, unknown>>)
      : [];
    const items: BillItemDTO[] = rawItems.map((it, idx) => ({
      id: idx + 1,
      productId: Math.trunc(Number(it.product_local_id ?? 0)),
      productName: String(it.product_name ?? ''),
      unit: String(it.unit ?? 'piece'),
      qty: Number(it.qty ?? 0),
      ratePaisa: Math.round(Number(it.rate_paisa ?? 0)),
      costRatePaisa: Math.round(Number(it.cost_rate_paisa ?? 0)),
      amountPaisa: Math.round(Number(it.amount_paisa ?? 0)),
      profitPaisa: Math.round(Number(it.profit_paisa ?? 0)),
    }));
    return { ...billObj, items };
  });

  const udhaarEntries: LocalUdhaarEntryRecord[] = (entryRes.data ?? []).map((row) => ({
    id: Math.trunc(Number(row.local_id ?? 0)),
    shopId: localShopId,
    customerId: Math.trunc(Number(row.customer_local_id ?? 0)),
    billId:
      typeof row.bill_local_id === 'number' && Number.isFinite(row.bill_local_id)
        ? Math.trunc(row.bill_local_id)
        : null,
    billNo: row.bill_no ? String(row.bill_no) : null,
    type: row.type === 'jama' ? 'jama' : 'liya',
    amountPaisa: Math.round(Number(row.amount_paisa ?? 0)),
    paymentType: (['Cash', 'eSewa', 'Khalti', 'Udhaar'].includes(String(row.payment_type))
      ? row.payment_type
      : 'Cash') as PaymentType,
    note: String(row.note ?? ''),
    nptDate: isoDate(row.npt_date),
    createdAt: isoTime(row.created_at),
    clientUuid: row.client_uuid ? String(row.client_uuid) : undefined,
  }));

  return {
    shop,
    snapshot: {
      products,
      customers,
      udhaarEntries,
      bills,
      lastSyncedAt: new Date().toISOString(),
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
        const costPricePaisa = rupeesToPaisa(Number(payload.costPrice ?? 0));
        const sellPricePaisa = rupeesToPaisa(Number(payload.sellPrice ?? 0));
        const stock = Math.max(0, Number(payload.stock ?? 0));
        const lowStockLimit = Math.max(0, Number(payload.lowStockLimit ?? 5));
        const unit = normalizeProductUnit(payload.unit);
        const serverId = makeNumericId();

        // Idempotent upsert by client_uuid
        const { data: existing } = await supabase
          .from('products')
          .select('local_id')
          .eq('client_uuid', op.clientUuid)
          .maybeSingle();

        let finalLocalId = serverId;
        if (existing?.local_id) {
          finalLocalId = Math.trunc(Number(existing.local_id));
        } else {
          const { error } = await supabase.from('products').insert({
            shop_id: shopDocId,
            owner_uid: ownerUid,
            local_id: serverId,
            client_uuid: op.clientUuid,
            name,
            company,
            sku,
            cost_price_paisa: costPricePaisa,
            sell_price_paisa: sellPricePaisa,
            stock,
            low_stock_limit: lowStockLimit,
            unit,
            is_active: true,
          });
          if (error) throw new Error(error.message);
        }

        const newProd: ProductDTO = {
          id: finalLocalId,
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
        prodMap.set(finalLocalId, newProd);
        if (rawTempId !== null) prodMap.set(rawTempId, newProd);
        prodIdByUuid.set(op.clientUuid, finalLocalId);
        results.push({
          clientUuid: op.clientUuid,
          opType: op.opType,
          status: existing ? 'already_synced' : 'synced',
          serverId: finalLocalId,
        });
      } else if (op.opType === 'purchase_create') {
        const payload = op.payload;
        const refUuid = typeof payload.productClientUuid === 'string' ? payload.productClientUuid : '';
        const targetLocalId = (refUuid && prodIdByUuid.get(refUuid)) || Number(payload.productId ?? 0);
        const qty = Number(payload.qty ?? 0);
        if (!Number.isFinite(qty) || qty <= 0) throw new Error('Invalid purchase qty.');
        const costPricePaisa = rupeesToPaisa(Number(payload.costPrice ?? 0));
        const supplierName = clip(String(payload.supplierName ?? ''), 160);

        const { data: existingPurchase } = await supabase
          .from('purchases')
          .select('id')
          .eq('client_uuid', op.clientUuid)
          .maybeSingle();

        if (existingPurchase?.id) {
          results.push({ clientUuid: op.clientUuid, opType: op.opType, status: 'already_synced' });
          continue;
        }

        const { data: prodRow } = await supabase
          .from('products')
          .select('id, stock')
          .eq('shop_id', shopDocId)
          .eq('local_id', targetLocalId)
          .maybeSingle();

        if (prodRow?.id) {
          const nextStock = Number((Number(prodRow.stock ?? 0) + qty).toFixed(3));
          const { error: uErr } = await supabase
            .from('products')
            .update({ stock: nextStock, cost_price_paisa: costPricePaisa })
            .eq('id', prodRow.id);
          if (uErr) throw new Error(uErr.message);
        }

        await supabase.from('purchases').insert({
          shop_id: shopDocId,
          owner_uid: ownerUid,
          product_local_id: Math.trunc(targetLocalId),
          client_uuid: op.clientUuid,
          supplier_name: supplierName,
          qty,
          cost_price_paisa: costPricePaisa,
          total_cost_paisa: Math.max(0, Math.round(costPricePaisa * qty)),
          npt_date: op.nptDate,
        });

        results.push({ clientUuid: op.clientUuid, opType: op.opType, status: 'synced' });
      } else if (op.opType === 'bill_create') {
        const payload = op.payload;
        const { data: existingBill } = await supabase
          .from('bills')
          .select('local_id, bill_no')
          .eq('client_uuid', op.clientUuid)
          .maybeSingle();

        if (existingBill?.local_id) {
          results.push({
            clientUuid: op.clientUuid,
            opType: op.opType,
            status: 'already_synced',
            serverId: Math.trunc(Number(existingBill.local_id)),
            billNo: String(existingBill.bill_no),
          });
          continue;
        }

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

        const localBillId = makeNumericId();
        const billNo = `${op.nptDate.replace(/-/g, '')}-${String(localBillId).slice(-4)}`;

        let totalPaisa = 0;
        let profitPaisa = 0;
        const itemRows: Array<Record<string, unknown>> = [];
        const stockUpdates: Array<{ id: string; nextStock: number }> = [];

        for (const rawIt of rawItems) {
          const refUuid = typeof rawIt.productClientUuid === 'string' ? rawIt.productClientUuid : '';
          const resolvedProdId = (refUuid && prodIdByUuid.get(refUuid)) || Number(rawIt.productId ?? 0);
          const qty = Number(rawIt.qty ?? 1);
          const cachedProd = prodMap.get(resolvedProdId);

          const { data: pRow } = await supabase
            .from('products')
            .select('id, name, unit, cost_price_paisa, sell_price_paisa, stock')
            .eq('shop_id', shopDocId)
            .eq('local_id', resolvedProdId)
            .maybeSingle();

          const pName = clip(String(pRow?.name ?? cachedProd?.name ?? 'Item'), 160);
          const unit = normalizeProductUnit(pRow?.unit ?? cachedProd?.unit ?? 'piece');
          const costRatePaisa = Math.max(
            0,
            Math.round(Number(pRow?.cost_price_paisa ?? cachedProd?.costPricePaisa ?? 0))
          );
          const sellRateDefault = Math.max(
            0,
            Math.round(Number(pRow?.sell_price_paisa ?? cachedProd?.sellPricePaisa ?? 0))
          );
          const ratePaisa =
            typeof rawIt.ratePaisa === 'number' && Number.isInteger(rawIt.ratePaisa) && rawIt.ratePaisa >= 0
              ? rawIt.ratePaisa
              : sellRateDefault;

          const amountPaisa = computeLineAmountPaisa(qty, ratePaisa);
          const lineProfitPaisa = computeLineProfitPaisa(qty, ratePaisa, costRatePaisa);
          totalPaisa += amountPaisa;
          profitPaisa += lineProfitPaisa;

          if (pRow?.id) {
            stockUpdates.push({
              id: String(pRow.id),
              nextStock: Math.max(0, Number((Number(pRow.stock ?? 0) - qty).toFixed(3))),
            });
          }

          itemRows.push({
            shop_id: shopDocId,
            owner_uid: ownerUid,
            product_local_id: Math.trunc(resolvedProdId),
            product_name: pName,
            unit,
            qty,
            rate_paisa: ratePaisa,
            cost_rate_paisa: costRatePaisa,
            amount_paisa: amountPaisa,
            profit_paisa: lineProfitPaisa,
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

        let custLocalId: number | null = customerByMobile.get(customerMobile)?.id ?? null;
        if (paymentType === 'Udhaar' && customerMobile && billDuePaisa > 0) {
          const { data: existingCust } = await supabase
            .from('customers')
            .select('id, local_id, name')
            .eq('shop_id', shopDocId)
            .eq('mobile', customerMobile)
            .maybeSingle();

          if (existingCust?.id) {
            custLocalId = Math.trunc(Number(existingCust.local_id));
            if (customerName && customerName !== existingCust.name) {
              await supabase.from('customers').update({ name: customerName }).eq('id', existingCust.id);
            }
          } else {
            custLocalId = makeNumericId();
            const { error: custErr } = await supabase.from('customers').insert({
              shop_id: shopDocId,
              owner_uid: ownerUid,
              local_id: custLocalId,
              name: customerName || customerMobile,
              mobile: customerMobile,
            });
            if (custErr) throw new Error(custErr.message);
            customerByMobile.set(customerMobile, {
              id: custLocalId,
              shopId: params.localShopId,
              name: customerName || customerMobile,
              mobile: customerMobile,
            });
          }
        }

        const { data: insertedBill, error: billErr } = await supabase
          .from('bills')
          .insert({
            shop_id: shopDocId,
            owner_uid: ownerUid,
            local_id: localBillId,
            client_uuid: op.clientUuid,
            bill_no: billNo,
            npt_date: op.nptDate,
            customer_local_id: custLocalId,
            customer_name: customerName,
            customer_mobile: customerMobile,
            payment_type: paymentType,
            record_type: recordType,
            total_paisa: safeTotalPaisa,
            paid_paisa: billPaidPaisa,
            due_paisa: billDuePaisa,
            paid_payment_type: paidPaymentType,
            profit_paisa: Math.round(profitPaisa),
          })
          .select('id')
          .single();
        if (billErr) throw new Error(billErr.message);

        if (itemRows.length > 0) {
          const { error: itemsErr } = await supabase
            .from('bill_items')
            .insert(itemRows.map((it) => ({ ...it, bill_id: insertedBill.id })));
          if (itemsErr) throw new Error(itemsErr.message);
        }

        for (const su of stockUpdates) {
          await supabase.from('products').update({ stock: su.nextStock }).eq('id', su.id);
        }

        if (paymentType === 'Udhaar' && custLocalId && billDuePaisa > 0) {
          const entryNote =
            billPaidPaisa > 0
              ? `Bill ${billNo} (Paid ${Math.round(billPaidPaisa / 100)} / ${Math.round(safeTotalPaisa / 100)})`
              : `Bill ${billNo}`;
          await supabase.from('udhaar_entries').insert({
            shop_id: shopDocId,
            owner_uid: ownerUid,
            local_id: makeNumericId(),
            client_uuid: `${op.clientUuid}_liya`,
            customer_local_id: Math.trunc(custLocalId),
            bill_local_id: localBillId,
            bill_no: billNo,
            type: 'liya',
            amount_paisa: Math.max(1, billDuePaisa),
            payment_type: 'Udhaar',
            note: clip(entryNote, 240),
            npt_date: op.nptDate,
          });
        }

        results.push({
          clientUuid: op.clientUuid,
          opType: op.opType,
          status: 'synced',
          serverId: localBillId,
          billNo,
        });
      } else if (op.opType === 'jama_create') {
        const payload = op.payload;
        const { data: existingEntry } = await supabase
          .from('udhaar_entries')
          .select('id')
          .eq('client_uuid', op.clientUuid)
          .maybeSingle();

        if (existingEntry?.id) {
          results.push({ clientUuid: op.clientUuid, opType: op.opType, status: 'already_synced' });
          continue;
        }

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

        let custLocalId = Number(payload.customerId ?? 0);
        if (customerMobile) {
          const { data: cRow } = await supabase
            .from('customers')
            .select('local_id')
            .eq('shop_id', shopDocId)
            .eq('mobile', customerMobile)
            .maybeSingle();
          if (cRow?.local_id) custLocalId = Math.trunc(Number(cRow.local_id));
        }

        // Load customer bills for FIFO settlement
        const candidateRowsMap = new Map<string, Record<string, unknown>>();
        if (isValidNepaliMobile(customerMobile)) {
          const { data: cBills } = await supabase
            .from('bills')
            .select('*')
            .eq('shop_id', shopDocId)
            .eq('customer_mobile', customerMobile)
            .limit(100);
          for (const b of cBills ?? []) {
            candidateRowsMap.set(String(b.id), b as Record<string, unknown>);
          }
        }
        if (linkedBillId || linkedBillNo) {
          const q = linkedBillId
            ? supabase.from('bills').select('*').eq('shop_id', shopDocId).eq('local_id', linkedBillId).limit(1)
            : supabase.from('bills').select('*').eq('shop_id', shopDocId).eq('bill_no', linkedBillNo).limit(1);
          const { data: bRows } = await q;
          for (const b of bRows ?? []) {
            candidateRowsMap.set(String(b.id), b as Record<string, unknown>);
          }
        }

        const candidateBills = Array.from(candidateRowsMap.values()).map((bd) => {
          const mapped = mapBillRow(bd, params.localShopId);
          return {
            ...mapped,
            rowId: String(bd.id),
            rawPaidPaymentType: bd.paid_payment_type,
          };
        });

        const { allocations } = allocateJamaToBills({
          bills: candidateBills,
          amountPaisa,
          targetBillId: linkedBillId,
          targetBillNo: linkedBillNo,
        });

        for (const alloc of allocations) {
          const existingPaidType = alloc.bill.rawPaidPaymentType;
          await supabase
            .from('bills')
            .update({
              paid_paisa: alloc.nextPaidPaisa,
              due_paisa: alloc.nextDuePaisa,
              paid_payment_type:
                existingPaidType === 'eSewa' || existingPaidType === 'Khalti' || existingPaidType === 'Cash'
                  ? existingPaidType
                  : paymentType,
            })
            .eq('id', alloc.bill.rowId);
        }

        const primaryBill = allocations[0]?.bill ?? null;
        const entryBillId =
          primaryBill && primaryBill.id > 0 ? Math.trunc(primaryBill.id) : linkedBillId;
        const entryBillNo = primaryBill?.billNo ? clip(primaryBill.billNo, 48) : linkedBillNo;

        const { error: eErr } = await supabase.from('udhaar_entries').insert({
          shop_id: shopDocId,
          owner_uid: ownerUid,
          local_id: makeNumericId(),
          client_uuid: op.clientUuid,
          customer_local_id: Math.trunc(custLocalId),
          bill_local_id: entryBillId,
          bill_no: entryBillNo,
          type: 'jama',
          amount_paisa: amountPaisa,
          payment_type: paymentType,
          note: note || (entryBillNo ? `Payment for Bill #${entryBillNo}` : 'Jama repayment'),
          npt_date: op.nptDate,
        });
        if (eErr) throw new Error(eErr.message);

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
  patch: Partial<Pick<ShopDTO, 'name' | 'address' | 'phone' | 'pan' | 'language' | 'logo'>>
): Promise<void> {
  const updatePayload: Record<string, unknown> = {};
  if (patch.name !== undefined) updatePayload.name = clip(patch.name, 160) || 'My Shop';
  if (patch.address !== undefined) updatePayload.address = clip(patch.address, 240);
  if (patch.phone !== undefined) updatePayload.phone = clip(patch.phone, 32);
  if (patch.pan !== undefined) updatePayload.pan = clip(patch.pan, 32);
  if (patch.language !== undefined) updatePayload.language = patch.language === 'en' ? 'en' : 'ne';
  if (patch.logo !== undefined) updatePayload.logo_url = patch.logo;
  const { error } = await supabase.from('shops').update(updatePayload).eq('id', shopDocId);
  if (error) throw new Error(error.message);
}

export async function updateCloudProduct(
  shopDocId: string,
  _ownerUid: string,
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
  const updatePayload: Record<string, unknown> = {};
  if (patch.name !== undefined) updatePayload.name = clip(patch.name, 160) || 'Product';
  if (patch.company !== undefined) updatePayload.company = clip(patch.company, 100);
  if (patch.sku !== undefined && patch.sku.trim()) updatePayload.sku = clip(normalizeSku(patch.sku), 64);
  if (patch.costPrice !== undefined) updatePayload.cost_price_paisa = rupeesToPaisa(patch.costPrice);
  if (patch.sellPrice !== undefined) updatePayload.sell_price_paisa = rupeesToPaisa(patch.sellPrice);
  if (patch.lowStockLimit !== undefined) updatePayload.low_stock_limit = Math.max(0, Number(patch.lowStockLimit));
  if (patch.unit !== undefined) updatePayload.unit = patch.unit;
  if (patch.isActive !== undefined) updatePayload.is_active = Boolean(patch.isActive);

  const { data: updatedRows, error } = await supabase
    .from('products')
    .update(updatePayload)
    .eq('shop_id', shopDocId)
    .eq('local_id', localProductId)
    .select('id');
  if (error) throw new Error(error.message);
  if (!updatedRows || updatedRows.length === 0) {
    throw new Error('Product was not found on server. Please refresh and try again.');
  }
}

export async function cancelCloudBill(
  shopDocId: string,
  _ownerUid: string,
  bill: BillDTO,
  reason: string
): Promise<BillDTO> {
  const cleanReason = clip(reason, 240) || 'Cancelled';
  const { error } = await supabase
    .from('bills')
    .update({
      is_cancelled: true,
      cancel_reason: cleanReason,
      cancelled_at: new Date().toISOString(),
    })
    .eq('shop_id', shopDocId)
    .eq('local_id', bill.id);
  if (error) throw new Error(error.message);

  // Restore stock for each item
  for (const it of bill.items ?? []) {
    const { data: prodRow } = await supabase
      .from('products')
      .select('id, stock')
      .eq('shop_id', shopDocId)
      .eq('local_id', it.productId)
      .maybeSingle();
    if (prodRow?.id) {
      const nextStock = Number((Number(prodRow.stock ?? 0) + Number(it.qty)).toFixed(3));
      await supabase.from('products').update({ stock: nextStock }).eq('id', prodRow.id);
    }
  }

  return { ...bill, isCancelled: true, cancelReason: cleanReason };
}

// ==================== SUPER ADMIN SUPABASE OPERATIONS ====================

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

  const { data: shopRows, error } = await supabase
    .from('shops')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);

  let todaySaleAll = 0;
  let monthSaleAll = 0;
  let monthProfitAll = 0;
  let totalUdhaarAll = 0;
  let activeShops = 0;

  const shops: CloudAdminShopDTO[] = await Promise.all(
    (shopRows ?? []).map(async (raw) => {
      const row = raw as Record<string, unknown>;
      const docId = String(row.id);
      const mapped = mapShopRow(row);
      const isExpired = isShopPlanExpired(mapped.planExpiry, today);
      if (mapped.isActive && !isExpired) activeShops += 1;

      const [prodRes, billRes, custRes, entryRes] = await Promise.all([
        supabase.from('products').select('is_active, stock, low_stock_limit').eq('shop_id', docId),
        supabase
          .from('bills')
          .select('npt_date, total_paisa, profit_paisa, is_cancelled')
          .eq('shop_id', docId),
        supabase.from('customers').select('local_id, name, mobile').eq('shop_id', docId),
        supabase
          .from('udhaar_entries')
          .select('local_id, customer_local_id, type, amount_paisa, payment_type, note, npt_date, created_at, is_cancelled')
          .eq('shop_id', docId),
      ]);

      if (prodRes.error) {
        console.warn(`Admin products load error for shop ${docId}:`, prodRes.error.message);
      }
      if (billRes.error) {
        console.warn(`Admin bills load error for shop ${docId}:`, billRes.error.message);
      }
      const activeProds = (prodRes.data ?? []).filter((p) => p.is_active !== false);
      const lowStockCount = activeProds.filter(
        (p) => Number(p.stock ?? 0) <= Number(p.low_stock_limit ?? 5)
      ).length;

      let todaySale = 0;
      let monthSale = 0;
      let monthProfit = 0;
      let billCount = 0;

      for (const b of billRes.data ?? []) {
        if (b.is_cancelled) continue;
        billCount += 1;
        const dStr = isoDate(b.npt_date);
        const total = Math.round(Number(b.total_paisa ?? 0));
        const profit = Math.round(Number(b.profit_paisa ?? 0));
        if (dStr === today) todaySale += total;
        if (dStr.startsWith(month)) {
          monthSale += total;
          monthProfit += profit;
        }
      }

      const customersLocal: LocalCustomerRecord[] = (custRes.data ?? []).map((c) => ({
        id: Math.trunc(Number(c.local_id ?? 0)),
        shopId: mapped.id,
        name: String(c.name ?? ''),
        mobile: String(c.mobile ?? ''),
      }));
      const entriesLocal: LocalUdhaarEntryRecord[] = (entryRes.data ?? [])
        .filter((e) => !e.is_cancelled)
        .map((e) => ({
          id: Math.trunc(Number(e.local_id ?? 0)),
          shopId: mapped.id,
          customerId: Math.trunc(Number(e.customer_local_id ?? 0)),
          billId: null,
          billNo: null,
          type: e.type === 'jama' ? 'jama' : 'liya',
          amountPaisa: Math.round(Number(e.amount_paisa ?? 0)),
          paymentType: (['Cash', 'eSewa', 'Khalti', 'Udhaar'].includes(String(e.payment_type))
            ? e.payment_type
            : 'Cash') as PaymentType,
          note: String(e.note ?? ''),
          nptDate: isoDate(e.npt_date),
          createdAt: isoTime(e.created_at),
        }));

      const udhaarSummary = computeLocalUdhaarSummary({
        customers: customersLocal,
        udhaarEntries: entriesLocal,
      });

      todaySaleAll += todaySale;
      monthSaleAll += monthSale;
      monthProfitAll += monthProfit;
      totalUdhaarAll += udhaarSummary.totalOutstandingPaisa;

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
        ownerMobile: String(row.owner_mobile ?? ''),
        ownerName: String(row.owner_name ?? ''),
        ownerEmail: String(row.owner_email ?? ''),
        claimed: row.claimed !== false,
        productCount: activeProds.length,
        lowStockCount,
        billCount,
        todaySalePaisa: todaySale,
        monthSalePaisa: monthSale,
        monthProfitPaisa: monthProfit,
        udhaarOutstandingPaisa: udhaarSummary.totalOutstandingPaisa,
        createdAt: isoTime(row.created_at),
      };
    })
  );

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
  const { error } = await supabase.from('admins').upsert(
    {
      uid,
      email: clip(email, 160).toLowerCase(),
    },
    { onConflict: 'uid' }
  );
  if (error) throw new Error(error.message);
  return { uid, email };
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
  const { data, error } = await supabase
    .from('shops')
    .insert({
      owner_uid: ownerUid,
      local_shop_id: localShopId,
      name: clip(payload.name, 160) || 'New Shop',
      address: clip(payload.address, 240),
      phone: clip(payload.phone || payload.ownerMobile, 32),
      pan: clip(payload.pan, 32),
      plan: payload.plan,
      plan_expiry: payload.planExpiry,
      is_active: true,
      language: 'ne',
      owner_name: clip(payload.ownerName, 120),
      owner_mobile: clip(normalizeNepaliMobile(payload.ownerMobile) || payload.ownerMobile, 32),
      owner_email: ownerEmail,
      claimed,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return String(data.id);
}

export async function adminUpdateCloudShop(
  shopDocId: string,
  patch: Partial<{ plan: ShopPlan; planExpiry: string; isActive: boolean; ownerEmail: string }>
): Promise<void> {
  const data: Record<string, unknown> = {};
  if (patch.plan !== undefined) data.plan = patch.plan;
  if (patch.planExpiry !== undefined) data.plan_expiry = patch.planExpiry;
  if (patch.isActive !== undefined) data.is_active = Boolean(patch.isActive);
  if (patch.ownerEmail !== undefined) data.owner_email = clip(patch.ownerEmail, 160).toLowerCase();
  const { error } = await supabase.from('shops').update(data).eq('id', shopDocId);
  if (error) throw new Error(error.message);
}

export async function adminDeleteCloudShop(shopDocId: string): Promise<void> {
  const { data, error } = await supabase
    .from('shops')
    .delete()
    .eq('id', shopDocId)
    .select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) {
    throw new Error('Shop could not be deleted (not found or permission denied).');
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

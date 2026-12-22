import type { ShopDTO } from './api';
import { normalizeProductUnit } from './businessRules';
import type { ShopOfflineSnapshot } from './offlineDb';
import { type CloudAuthUser, supabase } from './supabase';
import { getNptDateOffsetString } from './timezone';

function clip(str: string | null | undefined, max: number): string {
  return (str ?? '').trim().slice(0, max);
}

export async function pushShopWorkspaceToCloud(params: {
  user: CloudAuthUser;
  shop: ShopDTO;
  snapshot: ShopOfflineSnapshot;
}): Promise<{ shopDocId: string; syncedProducts: number; syncedBills: number }> {
  const { user, shop, snapshot } = params;
  const uid = user.uid;

  // Ensure shop exists in Supabase
  const { data: existingShops } = await supabase
    .from('shops')
    .select('id')
    .eq('owner_uid', uid)
    .limit(1);

  let shopId: string;
  if (existingShops && existingShops[0]?.id) {
    shopId = String(existingShops[0].id);
    await supabase
      .from('shops')
      .update({
        name: clip(shop.name, 160) || 'My Shop',
        address: clip(shop.address, 240),
        phone: clip(shop.phone, 32),
        pan: clip(shop.pan, 32),
        language: shop.language === 'en' ? 'en' : 'ne',
        ...(shop.logo ? { logo_url: shop.logo } : {}),
      })
      .eq('id', shopId);
  } else {
    const { data: created, error } = await supabase
      .from('shops')
      .insert({
        owner_uid: uid,
        local_shop_id: Math.max(1, Math.trunc(shop.id)),
        name: clip(shop.name, 160) || 'My Shop',
        address: clip(shop.address, 240),
        phone: clip(shop.phone, 32),
        pan: clip(shop.pan, 32),
        logo_url: shop.logo ?? null,
        plan: shop.plan,
        plan_expiry: shop.planExpiry || getNptDateOffsetString(30),
        is_active: shop.isActive,
        language: shop.language === 'en' ? 'en' : 'ne',
        owner_name: clip(user.displayName || 'Shop Owner', 120),
        owner_email: clip(user.email || '', 160).toLowerCase(),
        claimed: true,
      })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    shopId = String(created.id);
  }

  let syncedProducts = 0;
  for (const p of snapshot.products) {
    const { error } = await supabase.from('products').upsert(
      {
        shop_id: shopId,
        owner_uid: uid,
        local_id: Math.trunc(p.id),
        name: clip(p.name, 160) || 'Product',
        company: clip(p.company, 100),
        sku: clip(p.sku, 64) || `SKU-${p.id}`,
        cost_price_paisa: Math.max(0, Math.round(p.costPricePaisa)),
        sell_price_paisa: Math.max(0, Math.round(p.sellPricePaisa)),
        stock: Math.max(0, Number(p.stock)),
        low_stock_limit: Math.max(0, Number(p.lowStockLimit)),
        unit: normalizeProductUnit(p.unit),
        is_active: p.isActive !== false,
      },
      { onConflict: 'shop_id,local_id' }
    );
    if (!error) syncedProducts += 1;
  }

  for (const c of snapshot.customers) {
    if (!c.mobile) continue;
    await supabase.from('customers').upsert(
      {
        shop_id: shopId,
        owner_uid: uid,
        local_id: Math.trunc(c.id),
        name: clip(c.name, 120) || c.mobile,
        mobile: clip(c.mobile, 32),
      },
      { onConflict: 'shop_id,mobile' }
    );
  }

  let syncedBills = 0;
  for (const b of snapshot.bills) {
    const total = Math.max(0, Math.round(b.totalPaisa));
    const paid =
      typeof b.paidPaisa === 'number'
        ? Math.min(total, Math.max(0, Math.round(b.paidPaisa)))
        : b.paymentType === 'Udhaar'
          ? 0
          : total;
    const due = Math.max(0, total - paid);

    const { data: billRow, error } = await supabase
      .from('bills')
      .upsert(
        {
          shop_id: shopId,
          owner_uid: uid,
          local_id: Math.trunc(b.id),
          bill_no: clip(b.billNo, 48),
          npt_date: b.nptDate,
          customer_local_id: b.customerId,
          customer_name: clip(b.customerName, 120),
          customer_mobile: clip(b.customerMobile, 32),
          payment_type: ['Cash', 'eSewa', 'Khalti', 'Udhaar'].includes(b.paymentType)
            ? b.paymentType
            : 'Cash',
          record_type: b.recordType === 'record' ? 'record' : 'bill',
          total_paisa: total,
          paid_paisa: paid,
          due_paisa: due,
          paid_payment_type: b.paidPaymentType ?? null,
          profit_paisa: Math.round(b.profitPaisa),
          is_cancelled: Boolean(b.isCancelled),
          cancel_reason: clip(b.cancelReason, 240),
        },
        { onConflict: 'shop_id,bill_no' }
      )
      .select('id')
      .single();

    if (!error && billRow?.id) {
      syncedBills += 1;
    }
  }

  return { shopDocId: shopId, syncedProducts, syncedBills };
}

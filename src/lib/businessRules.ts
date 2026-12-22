import { computeLineAmountPaisa, computeLineProfitPaisa, formatNPR } from './money';
import { formatNptDateTime, formatNptMonthLabel, formatNptShortDate, getNptDateString } from './timezone';

export type PaymentType = 'Cash' | 'eSewa' | 'Khalti' | 'Udhaar';
export type BillRecordType = 'bill' | 'record';
export type UserRole = 'admin' | 'owner' | 'staff';
export type ShopPlan = 'Demo' | 'Basic' | 'Standard';
export const PRODUCT_UNITS = [
  'piece',
  'g',
  'kg',
  'ml',
  'litre',
  'packet',
  'box',
  'dozen',
  'bottle',
  'strip',
  'bag',
  'bundle',
  'can',
  'jar',
  'pouch',
  'roll',
  'pair',
  'set',
  'tablet',
  'metre',
] as const;

export type ProductUnit = (typeof PRODUCT_UNITS)[number];
export type Language = 'ne' | 'en';

const PRODUCT_UNIT_SET = new Set<string>(PRODUCT_UNITS);

export function normalizeProductUnit(raw: unknown): ProductUnit {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === 'gm' || val === 'gram' || val === 'grams') return 'g';
  if (val === 'l' || val === 'ltr' || val === 'liter') return 'litre';
  if (val === 'pc' || val === 'pcs') return 'piece';
  if (val === 'pkt' || val === 'pack') return 'packet';
  if (val === 'm' || val === 'meter') return 'metre';
  if (val === 'tab' || val === 'tabs') return 'tablet';
  if (val === 'doz') return 'dozen';
  if (val === 'btl') return 'bottle';
  if (PRODUCT_UNIT_SET.has(val)) return val as ProductUnit;
  return 'piece';
}

const UNIT_LABELS: Record<ProductUnit, { en: string; ne: string }> = {
  piece: { en: 'piece (pc)', ne: 'थान (piece)' },
  g: { en: 'g (gram)', ne: 'ग्राम (g)' },
  kg: { en: 'kg (kilogram)', ne: 'केजी (kg)' },
  ml: { en: 'ml (millilitre)', ne: 'मिलि (ml)' },
  litre: { en: 'litre (L)', ne: 'लिटर (litre)' },
  packet: { en: 'packet (pkt)', ne: 'प्याकेट (packet)' },
  box: { en: 'box', ne: 'बक्स (box)' },
  dozen: { en: 'dozen (12)', ne: 'दर्जन (dozen)' },
  bottle: { en: 'bottle', ne: 'बोतल (bottle)' },
  strip: { en: 'strip', ne: 'स्ट्रिप (strip)' },
  bag: { en: 'bag / sack', ne: 'बोरा / झोला (bag)' },
  bundle: { en: 'bundle', ne: 'बण्डल (bundle)' },
  can: { en: 'can / tin', ne: 'क्यान / टिन (can)' },
  jar: { en: 'jar / dabba', ne: 'जार / डब्बा (jar)' },
  pouch: { en: 'pouch', ne: 'पाउच (pouch)' },
  roll: { en: 'roll', ne: 'रोल (roll)' },
  pair: { en: 'pair', ne: 'जोडी (pair)' },
  set: { en: 'set', ne: 'सेट (set)' },
  tablet: { en: 'tablet / cap', ne: 'ट्याब्लेट (tablet)' },
  metre: { en: 'metre (m)', ne: 'मिटर (metre)' },
};

export function formatUnitOptionLabel(unit: ProductUnit, lang: Language): string {
  return UNIT_LABELS[unit]?.[lang] ?? unit;
}

export function normalizeSku(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function generateProductSku(
  productName: string,
  company: string,
  existingSkus: Iterable<string>
): string {
  const taken = new Set<string>();
  for (const s of existingSkus) {
    const norm = normalizeSku(s);
    if (norm) taken.add(norm);
  }

  const companyAlpha = company.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const nameAlpha = productName.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const prefix = (companyAlpha || nameAlpha || 'PRD').slice(0, 3).padEnd(3, 'X');

  for (let i = 1; i <= 9999; i++) {
    const candidate = `${prefix}-${String(i).padStart(3, '0')}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

export interface SaleItemInput {
  productId: number;
  qty: number;
  ratePaisa?: number;
}

export interface ProductSnapshot {
  id: number;
  name: string;
  unit: ProductUnit;
  stock: number;
  sellPricePaisa: number;
  costPricePaisa: number;
  isActive: boolean;
}

export interface ValidatedSaleLine {
  productId: number;
  productName: string;
  unit: ProductUnit;
  qty: number;
  ratePaisa: number;
  costRatePaisa: number;
  amountPaisa: number;
  profitPaisa: number;
}

export function formatBillNo(nptDate: string, seq: number): string {
  const compactDate = nptDate.replace(/-/g, '');
  return `${compactDate}-${String(seq).padStart(3, '0')}`;
}

export function parseBillSequence(billNo: string): number {
  const parts = billNo.split('-');
  const last = Number(parts[parts.length - 1]);
  return Number.isFinite(last) ? last : 0;
}

export function validateSaleItems(
  items: SaleItemInput[],
  productsById: Map<number, ProductSnapshot>
): { ok: true; lines: ValidatedSaleLine[]; totalPaisa: number; profitPaisa: number } | { ok: false; error: string } {
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, error: 'Select at least one product to create a bill.' };
  }

  // Merge duplicate productIds in cart to check aggregate stock accurately
  const merged = new Map<number, { qty: number; ratePaisa?: number }>();
  for (const item of items) {
    if (!Number.isInteger(item.productId) || item.productId <= 0) {
      return { ok: false, error: 'Invalid product selected.' };
    }
    if (!Number.isFinite(item.qty) || item.qty <= 0) {
      return { ok: false, error: 'Quantity must be greater than zero.' };
    }
    if (item.ratePaisa !== undefined && (!Number.isInteger(item.ratePaisa) || item.ratePaisa < 0)) {
      return { ok: false, error: 'Price must be zero or a valid positive amount.' };
    }
    const prev = merged.get(item.productId);
    merged.set(item.productId, {
      qty: Number(((prev?.qty ?? 0) + item.qty).toFixed(3)),
      ratePaisa: item.ratePaisa ?? prev?.ratePaisa,
    });
  }

  const lines: ValidatedSaleLine[] = [];
  let totalPaisa = 0;
  let profitPaisa = 0;

  for (const [productId, entry] of merged.entries()) {
    const product = productsById.get(productId);
    if (!product || !product.isActive) {
      return { ok: false, error: 'One of the selected products is unavailable or deactivated.' };
    }
    if (entry.qty > product.stock + 1e-9) {
      return {
        ok: false,
        error: `Insufficient stock for ${product.name}. Available: ${product.stock} ${product.unit}.`,
      };
    }
    const effectiveRatePaisa = entry.ratePaisa ?? product.sellPricePaisa;
    const amountPaisa = computeLineAmountPaisa(entry.qty, effectiveRatePaisa);
    const lineProfitPaisa = computeLineProfitPaisa(entry.qty, effectiveRatePaisa, product.costPricePaisa);
    lines.push({
      productId: product.id,
      productName: product.name,
      unit: product.unit,
      qty: entry.qty,
      ratePaisa: effectiveRatePaisa,
      costRatePaisa: product.costPricePaisa,
      amountPaisa,
      profitPaisa: lineProfitPaisa,
    });
    totalPaisa += amountPaisa;
    profitPaisa += lineProfitPaisa;
  }

  return { ok: true, lines, totalPaisa, profitPaisa };
}

export function calculateUdhaarBalancePaisa(
  entries: Array<{ type: 'liya' | 'jama'; amountPaisa: number; isCancelled?: boolean }>
): number {
  let balance = 0;
  for (const entry of entries) {
    if (entry.isCancelled) continue;
    if (entry.type === 'liya') {
      balance += entry.amountPaisa;
    } else if (entry.type === 'jama') {
      balance -= entry.amountPaisa;
    }
  }
  return balance;
}

export function canCancelBill(params: {
  userRole: UserRole;
  billNptDate: string;
  todayNptDate?: string;
  isCancelled: boolean;
  reason: string;
}): { ok: true } | { ok: false; error: string } {
  const today = params.todayNptDate ?? getNptDateString();
  if (params.userRole !== 'owner') {
    return { ok: false, error: 'Only the shop owner can cancel a bill.' };
  }
  if (params.isCancelled) {
    return { ok: false, error: 'This bill is already cancelled.' };
  }
  if (params.billNptDate !== today) {
    return { ok: false, error: 'Only today’s bills can be cancelled.' };
  }
  if (!params.reason || params.reason.trim().length < 3) {
    return { ok: false, error: 'Please enter a valid cancellation reason.' };
  }
  return { ok: true };
}

export function isShopPlanExpired(planExpiryNpt: string, todayNpt: string = getNptDateString()): boolean {
  if (!planExpiryNpt) return true;
  return planExpiryNpt < todayNpt;
}

export function normalizeNepaliMobile(mobile: string): string {
  return mobile.replace(/[\s\-+]/g, '').replace(/^977/, '');
}

export function isValidNepaliMobile(mobile: string): boolean {
  const normalized = normalizeNepaliMobile(mobile);
  return /^9[678]\d{8}$/.test(normalized) || /^\d{10}$/.test(normalized);
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const encoded = encodeURIComponent(message);
  if (phone) {
    const clean = phone.replace(/\D/g, '');
    if (clean.length === 10) {
      return `https://wa.me/977${clean}?text=${encoded}`;
    }
    if (clean.length > 10) {
      return `https://wa.me/${clean}?text=${encoded}`;
    }
  }
  return `https://wa.me/?text=${encoded}`;
}

export function buildSmsUrl(phone: string | null | undefined, message: string): string {
  const encoded = encodeURIComponent(message);
  if (phone) {
    const clean = phone.replace(/\D/g, '');
    if (clean.length === 10) {
      return `sms:+977${clean}?body=${encoded}`;
    }
    if (clean.length > 10) {
      return `sms:+${clean}?body=${encoded}`;
    }
  }
  return `sms:?body=${encoded}`;
}

export function buildBillWhatsAppText(params: {
  shopName: string;
  shopAddress: string;
  shopPhone: string;
  shopPan: string;
  billNo: string;
  createdAt: string;
  customerName?: string;
  paymentType: PaymentType;
  totalPaisa: number;
  paidPaisa?: number;
  duePaisa?: number;
  paidPaymentType?: Exclude<PaymentType, 'Udhaar'>;
  items: Array<{ productName: string; qty: number; unit: string; ratePaisa: number; amountPaisa: number }>;
}): string {
  const showPartialLines =
    params.paymentType === 'Udhaar' ||
    (typeof params.paidPaisa === 'number' && params.paidPaisa < params.totalPaisa) ||
    (typeof params.duePaisa === 'number' && params.duePaisa > 0);
  const effectivePaid =
    typeof params.paidPaisa === 'number'
      ? Math.max(0, Math.min(params.totalPaisa, params.paidPaisa))
      : params.paymentType === 'Udhaar'
        ? 0
        : params.totalPaisa;
  const effectiveDue =
    typeof params.duePaisa === 'number'
      ? Math.max(0, params.duePaisa)
      : Math.max(0, params.totalPaisa - effectivePaid);

  const lines = [
    `*${params.shopName}*`,
    params.shopAddress ? params.shopAddress : null,
    params.shopPan ? `PAN: ${params.shopPan}` : null,
    `Bill No: ${params.billNo}`,
    `Date: ${formatNptDateTime(params.createdAt)}`,
    params.customerName ? `Customer: ${params.customerName}` : null,
    '------------------------',
    ...params.items.map(
      (item, idx) =>
        `${idx + 1}. ${item.productName} (${item.qty} ${item.unit} x ${formatNPR(item.ratePaisa)}) = ${formatNPR(item.amountPaisa)}`
    ),
    '------------------------',
    `*Total: ${formatNPR(params.totalPaisa)}*`,
    showPartialLines
      ? `Paid${params.paidPaymentType ? ` (${params.paidPaymentType})` : ''}: ${formatNPR(effectivePaid)}`
      : null,
    showPartialLines
      ? effectiveDue > 0
        ? `*Udhaar Baki: ${formatNPR(effectiveDue)}*`
        : 'Status: Paid in Full'
      : null,
    `Payment: ${params.paymentType}`,
    '',
    'Thank you for shopping with us!',
  ].filter(Boolean);
  return lines.join('\n');
}

export function buildUdhaarReminderWhatsAppText(params: {
  shopName: string;
  shopPhone: string;
  customerName: string;
  balancePaisa: number;
}): string {
  return [
    `Namaste ${params.customerName} ji,`,
    `${params.shopName} bata samjhana: Tapai ko *${formatNPR(params.balancePaisa)}* udhaar baki cha.`,
    `Kripaya samaya ma bhuktani garidinu hola.`,
    params.shopPhone ? `Samparka: ${params.shopPhone}` : '',
    'Dhanyabad!',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildDailyReportWhatsAppText(params: {
  shopName: string;
  nptDate: string;
  totalSalePaisa: number;
  totalProfitPaisa: number;
  billCount: number;
  cashPaisa: number;
  esewaPaisa: number;
  khaltiPaisa: number;
  udhaarPaisa: number;
  totalUdhaarOutstandingPaisa: number;
}): string {
  return [
    `*${params.shopName} — Daily Hisaab*`,
    `Date: ${formatNptShortDate(params.nptDate)}`,
    '------------------------',
    `Total Sale: *${formatNPR(params.totalSalePaisa)}* (${params.billCount} bills)`,
    `Total Profit: *${formatNPR(params.totalProfitPaisa)}*`,
    `Cash: ${formatNPR(params.cashPaisa)}`,
    `eSewa: ${formatNPR(params.esewaPaisa)}`,
    `Khalti: ${formatNPR(params.khaltiPaisa)}`,
    `Udhaar Sale: ${formatNPR(params.udhaarPaisa)}`,
    '------------------------',
    `Total Market Udhaar Baki: ${formatNPR(params.totalUdhaarOutstandingPaisa)}`,
  ].join('\n');
}

export function buildMonthlyReportWhatsAppText(params: {
  shopName: string;
  nptMonth: string;
  totalSalePaisa: number;
  totalProfitPaisa: number;
  billCount: number;
  cashPaisa: number;
  esewaPaisa: number;
  khaltiPaisa: number;
  udhaarPaisa: number;
  jamaMonthPaisa: number;
  totalUdhaarOutstandingPaisa: number;
}): string {
  return [
    `*${params.shopName} — Monthly Hisaab*`,
    `Month: ${formatNptMonthLabel(params.nptMonth)}`,
    '------------------------',
    `Total Sale: *${formatNPR(params.totalSalePaisa)}* (${params.billCount} bills)`,
    `Total Profit: *${formatNPR(params.totalProfitPaisa)}*`,
    `Cash: ${formatNPR(params.cashPaisa)}`,
    `eSewa: ${formatNPR(params.esewaPaisa)}`,
    `Khalti: ${formatNPR(params.khaltiPaisa)}`,
    `Udhaar Sale: ${formatNPR(params.udhaarPaisa)}`,
    `Udhaar Jama: ${formatNPR(params.jamaMonthPaisa)}`,
    '------------------------',
    `Total Market Udhaar Baki: ${formatNPR(params.totalUdhaarOutstandingPaisa)}`,
  ].join('\n');
}


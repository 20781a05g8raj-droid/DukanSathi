import { useEffect, useState } from 'react';
import type { PaymentType } from './businessRules';
import type { ProductDTO } from './api';
import { getNptDateString } from './timezone';

export interface SalesNotebookEntry {
  id: string;
  shopId: number;
  productId: number | null;
  productName: string;
  company: string;
  unit: string;
  qty: number;
  listedUnitPricePaisa: number | null;
  costUnitPricePaisa: number | null;
  listedTotalPaisa: number | null;
  costTotalPaisa: number | null;
  soldTotalPaisa: number;
  /** Profit = soldTotalPaisa - costTotalPaisa (null if cost unknown) */
  profitPaisa: number | null;
  /** Kam paisa aaya / shortfall = max(0, listedTotalPaisa - soldTotalPaisa) */
  shortfallPaisa: number;
  /** Extra received above listed price = max(0, soldTotalPaisa - listedTotalPaisa) */
  extraPaisa: number;
  paymentType: PaymentType;
  note: string;
  nptDate: string;
  createdAt: string;
  /** Optional batch ID shared by multiple items saved together for one customer */
  groupId?: string;
  /** Number of items saved together in this customer batch */
  groupSize?: number;
}

export interface NotebookDraftItemInput {
  productId: number | null;
  productName: string;
  company?: string;
  unit?: string;
  qty: number;
  listedUnitPricePaisa: number | null;
  costUnitPricePaisa: number | null;
  soldTotalPaisa: number;
}

export interface NotebookDisplayGroup {
  key: string;
  groupId: string | null;
  entries: SalesNotebookEntry[];
  summary: NotebookSummary;
  paymentType: PaymentType;
  note: string;
  nptDate: string;
  createdAt: string;
}

export interface NotebookComputedMetrics {
  listedTotalPaisa: number | null;
  costTotalPaisa: number | null;
  soldTotalPaisa: number;
  profitPaisa: number | null;
  shortfallPaisa: number;
  extraPaisa: number;
}

export interface NotebookSummary {
  entryCount: number;
  totalQty: number;
  totalSoldPaisa: number;
  totalListedPaisa: number;
  totalCostPaisa: number;
  totalProfitPaisa: number;
  profitKnownCount: number;
  totalShortfallPaisa: number;
  shortfallCount: number;
  totalExtraPaisa: number;
  lossCount: number;
  byPayment: Record<PaymentType, number>;
}

const STORAGE_PREFIX = 'ds_sales_notebook_v1_';
const listeners = new Map<number, Set<() => void>>();

function storageKey(shopId: number): string {
  return `${STORAGE_PREFIX}${shopId}`;
}

function hasLocalStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function emitChange(shopId: number): void {
  const subs = listeners.get(shopId);
  if (!subs) return;
  for (const fn of subs) fn();
}

export function subscribeNotebook(shopId: number, fn: () => void): () => void {
  let set = listeners.get(shopId);
  if (!set) {
    set = new Set();
    listeners.set(shopId, set);
  }
  set.add(fn);
  return () => {
    set?.delete(fn);
    if (set && set.size === 0) listeners.delete(shopId);
  };
}

export function readNotebookEntries(shopId: number): SalesNotebookEntry[] {
  if (!hasLocalStorage() || !Number.isFinite(shopId)) return [];
  try {
    const raw = window.localStorage.getItem(storageKey(shopId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as SalesNotebookEntry[])
      .filter((e) => e && typeof e.id === 'string' && typeof e.productName === 'string')
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  } catch {
    return [];
  }
}

function writeNotebookEntries(shopId: number, entries: SalesNotebookEntry[]): void {
  if (!hasLocalStorage() || !Number.isFinite(shopId)) return;
  try {
    window.localStorage.setItem(storageKey(shopId), JSON.stringify(entries));
  } catch {
    // ignore storage quota errors gracefully
  }
  emitChange(shopId);
}

/** Match a typed name against listed active products (exact match preferred). */
export function matchProductByName(
  name: string,
  products: ProductDTO[]
): ProductDTO | null {
  const clean = name.trim().toLowerCase();
  if (!clean) return null;
  const active = products.filter((p) => p.isActive !== false);
  const exact = active.find((p) => p.name.trim().toLowerCase() === clean);
  if (exact) return exact;
  return active.find((p) => (p.sku || '').trim().toLowerCase() === clean) ?? null;
}

/** Compute live Profit & Kam Paisa Aaya (shortfall) values. */
export function computeNotebookMetrics(params: {
  qty: number;
  soldTotalPaisa: number;
  listedUnitPricePaisa: number | null;
  costUnitPricePaisa: number | null;
}): NotebookComputedMetrics {
  const safeQty = Number.isFinite(params.qty) && params.qty > 0 ? params.qty : 1;
  const safeSold = Math.max(0, Math.round(params.soldTotalPaisa));

  const listedTotalPaisa =
    params.listedUnitPricePaisa !== null && Number.isFinite(params.listedUnitPricePaisa)
      ? Math.round(safeQty * params.listedUnitPricePaisa)
      : null;

  const costTotalPaisa =
    params.costUnitPricePaisa !== null && Number.isFinite(params.costUnitPricePaisa)
      ? Math.round(safeQty * params.costUnitPricePaisa)
      : null;

  const profitPaisa = costTotalPaisa !== null ? safeSold - costTotalPaisa : null;
  const shortfallPaisa = listedTotalPaisa !== null ? Math.max(0, listedTotalPaisa - safeSold) : 0;
  const extraPaisa = listedTotalPaisa !== null ? Math.max(0, safeSold - listedTotalPaisa) : 0;

  return {
    listedTotalPaisa,
    costTotalPaisa,
    soldTotalPaisa: safeSold,
    profitPaisa,
    shortfallPaisa,
    extraPaisa,
  };
}

function createUniqueId(prefix: string): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `${prefix}_${crypto.randomUUID()}`
    : `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Proportionally distribute a lump-sum customer payment across multiple items
 * using integer paisa math so the allocated parts always sum exactly to targetTotalPaisa.
 */
export function allocateTotalPaisa(weights: number[], targetTotalPaisa: number): number[] {
  const count = weights.length;
  if (count === 0) return [];
  const target = Math.max(0, Math.round(targetTotalPaisa));
  if (count === 1) return [target];

  const safeWeights = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const weightSum = safeWeights.reduce((acc, w) => acc + w, 0);
  const effectiveWeights = weightSum > 0 ? safeWeights : safeWeights.map(() => 1);
  const totalWeight = effectiveWeights.reduce((acc, w) => acc + w, 0);

  const exactShares = effectiveWeights.map((w) => (w / totalWeight) * target);
  const floors = exactShares.map((s) => Math.floor(s));
  let remainder = target - floors.reduce((acc, v) => acc + v, 0);

  // Distribute remaining paisa to items with largest fractional part
  const order = exactShares
    .map((s, idx) => ({ idx, frac: s - Math.floor(s) }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);

  for (let i = 0; i < order.length && remainder > 0; i += 1) {
    floors[order[i].idx] += 1;
    remainder -= 1;
  }

  return floors;
}

export function addNotebookEntry(params: {
  shopId: number;
  productId: number | null;
  productName: string;
  company?: string;
  unit?: string;
  qty: number;
  listedUnitPricePaisa: number | null;
  costUnitPricePaisa: number | null;
  soldTotalPaisa: number;
  paymentType: PaymentType;
  note?: string;
  nptDate?: string;
}): SalesNotebookEntry {
  const [created] = addNotebookEntriesBatch({
    shopId: params.shopId,
    items: [
      {
        productId: params.productId,
        productName: params.productName,
        company: params.company,
        unit: params.unit,
        qty: params.qty,
        listedUnitPricePaisa: params.listedUnitPricePaisa,
        costUnitPricePaisa: params.costUnitPricePaisa,
        soldTotalPaisa: params.soldTotalPaisa,
      },
    ],
    paymentType: params.paymentType,
    note: params.note,
    nptDate: params.nptDate,
  });
  return created;
}

/**
 * Save one or multiple items atomically as a single customer sale batch.
 * When saving 2+ items, they share a groupId so they render grouped together.
 * If overrideTotalPaisa is provided, the lump-sum total is proportionally distributed.
 */
export function addNotebookEntriesBatch(params: {
  shopId: number;
  items: NotebookDraftItemInput[];
  overrideTotalPaisa?: number | null;
  paymentType: PaymentType;
  note?: string;
  nptDate?: string;
}): SalesNotebookEntry[] {
  if (params.items.length === 0) return [];

  const nowMs = Date.now();
  const nptDate = params.nptDate ?? getNptDateString();
  const cleanNote = (params.note || '').trim();
  const isBatch = params.items.length >= 2;
  const groupId = isBatch ? createUniqueId('nbg') : undefined;

  // Determine per-item soldTotalPaisa (respect optional lump-sum override)
  const weights = params.items.map((item) => {
    if (item.soldTotalPaisa > 0) return item.soldTotalPaisa;
    if (item.listedUnitPricePaisa !== null && item.listedUnitPricePaisa > 0) {
      return Math.round((item.qty > 0 ? item.qty : 1) * item.listedUnitPricePaisa);
    }
    return 0;
  });

  const hasOverride =
    params.overrideTotalPaisa !== null &&
    params.overrideTotalPaisa !== undefined &&
    Number.isFinite(params.overrideTotalPaisa) &&
    params.overrideTotalPaisa >= 0;

  const allocatedSold = hasOverride
    ? allocateTotalPaisa(weights, params.overrideTotalPaisa as number)
    : params.items.map((item) => Math.max(0, Math.round(item.soldTotalPaisa)));

  const createdEntries: SalesNotebookEntry[] = params.items.map((item, idx) => {
    const safeQty = Number((item.qty > 0 ? item.qty : 1).toFixed(3));
    const soldTotalPaisa = allocatedSold[idx];
    const metrics = computeNotebookMetrics({
      qty: safeQty,
      soldTotalPaisa,
      listedUnitPricePaisa: item.listedUnitPricePaisa,
      costUnitPricePaisa: item.costUnitPricePaisa,
    });

    // Stagger timestamps by 1ms reversed so item order inside the group stays stable
    const createdAt = new Date(nowMs + (params.items.length - idx)).toISOString();

    const entry: SalesNotebookEntry = {
      id: createUniqueId('nb'),
      shopId: params.shopId,
      productId: item.productId,
      productName: item.productName.trim(),
      company: (item.company || '').trim(),
      unit: (item.unit || 'piece').trim(),
      qty: safeQty,
      listedUnitPricePaisa: item.listedUnitPricePaisa,
      costUnitPricePaisa: item.costUnitPricePaisa,
      listedTotalPaisa: metrics.listedTotalPaisa,
      costTotalPaisa: metrics.costTotalPaisa,
      soldTotalPaisa: metrics.soldTotalPaisa,
      profitPaisa: metrics.profitPaisa,
      shortfallPaisa: metrics.shortfallPaisa,
      extraPaisa: metrics.extraPaisa,
      paymentType: params.paymentType,
      note: cleanNote,
      nptDate,
      createdAt,
    };

    if (groupId) {
      entry.groupId = groupId;
      entry.groupSize = params.items.length;
    }

    return entry;
  });

  const current = readNotebookEntries(params.shopId);
  writeNotebookEntries(params.shopId, [...createdEntries, ...current]);
  return createdEntries;
}

export function deleteNotebookEntry(shopId: number, entryId: string): void {
  const current = readNotebookEntries(shopId);
  writeNotebookEntries(
    shopId,
    current.filter((e) => e.id !== entryId)
  );
}

export function deleteNotebookGroup(shopId: number, groupId: string): void {
  const current = readNotebookEntries(shopId);
  writeNotebookEntries(
    shopId,
    current.filter((e) => e.groupId !== groupId)
  );
}

/**
 * Group consecutive/matching multi-item entries sharing the same groupId
 * while keeping single-item entries standalone.
 */
export function groupNotebookEntries(entries: SalesNotebookEntry[]): NotebookDisplayGroup[] {
  const groupMap = new Map<string, SalesNotebookEntry[]>();
  const orderedKeys: string[] = [];

  for (const e of entries) {
    const key = e.groupId ? `g:${e.groupId}` : `s:${e.id}`;
    const existing = groupMap.get(key);
    if (existing) {
      existing.push(e);
    } else {
      groupMap.set(key, [e]);
      orderedKeys.push(key);
    }
  }

  return orderedKeys.map((key) => {
    const groupEntries = groupMap.get(key) ?? [];
    const first = groupEntries[0];
    return {
      key,
      groupId: groupEntries.length >= 2 && first?.groupId ? first.groupId : null,
      entries: groupEntries,
      summary: summarizeNotebookEntries(groupEntries),
      paymentType: first.paymentType,
      note: first.note,
      nptDate: first.nptDate,
      createdAt: first.createdAt,
    };
  });
}

export function summarizeNotebookEntries(entries: SalesNotebookEntry[]): NotebookSummary {
  const byPayment: Record<PaymentType, number> = {
    Cash: 0,
    eSewa: 0,
    Khalti: 0,
    Udhaar: 0,
  };

  let totalQty = 0;
  let totalSoldPaisa = 0;
  let totalListedPaisa = 0;
  let totalCostPaisa = 0;
  let totalProfitPaisa = 0;
  let profitKnownCount = 0;
  let totalShortfallPaisa = 0;
  let shortfallCount = 0;
  let totalExtraPaisa = 0;
  let lossCount = 0;

  for (const e of entries) {
    totalQty += e.qty;
    totalSoldPaisa += e.soldTotalPaisa;
    if (e.listedTotalPaisa !== null) totalListedPaisa += e.listedTotalPaisa;
    if (e.costTotalPaisa !== null) totalCostPaisa += e.costTotalPaisa;
    if (e.profitPaisa !== null) {
      totalProfitPaisa += e.profitPaisa;
      profitKnownCount += 1;
      if (e.profitPaisa < 0) lossCount += 1;
    }
    if (e.shortfallPaisa > 0) {
      totalShortfallPaisa += e.shortfallPaisa;
      shortfallCount += 1;
    }
    if (e.extraPaisa > 0) {
      totalExtraPaisa += e.extraPaisa;
    }
    byPayment[e.paymentType] = (byPayment[e.paymentType] ?? 0) + e.soldTotalPaisa;
  }

  return {
    entryCount: entries.length,
    totalQty: Number(totalQty.toFixed(3)),
    totalSoldPaisa,
    totalListedPaisa,
    totalCostPaisa,
    totalProfitPaisa,
    profitKnownCount,
    totalShortfallPaisa,
    shortfallCount,
    totalExtraPaisa,
    lossCount,
    byPayment,
  };
}

export function buildNotebookWhatsAppText(params: {
  shopName: string;
  label: string;
  entries: SalesNotebookEntry[];
}): string {
  const s = summarizeNotebookEntries(params.entries);
  const fmt = (paisa: number) => `Rs. ${(paisa / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  const lines: string[] = [
    `*${params.shopName} — Sales Notebook*`,
    `Period: ${params.label}`,
    `Entries: ${s.entryCount}`,
    `Total Sold: ${fmt(s.totalSoldPaisa)}`,
  ];
  if (s.profitKnownCount > 0) {
    lines.push(`Total Profit: ${fmt(s.totalProfitPaisa)}`);
  }
  if (s.totalShortfallPaisa > 0) {
    lines.push(`Kam Paisa / Shortfall: ${fmt(s.totalShortfallPaisa)}`);
  }
  lines.push('');
  for (const e of params.entries.slice(0, 15)) {
    const parts = [`• ${e.productName} (${e.qty} ${e.unit}) — ${fmt(e.soldTotalPaisa)}`];
    if (e.profitPaisa !== null) {
      parts.push(`[Profit: ${e.profitPaisa >= 0 ? '+' : ''}${fmt(e.profitPaisa)}]`);
    }
    if (e.shortfallPaisa > 0) {
      parts.push(`[Kam: ${fmt(e.shortfallPaisa)}]`);
    }
    lines.push(parts.join(' '));
  }
  if (params.entries.length > 15) {
    lines.push(`... +${params.entries.length - 15} more entries`);
  }
  return lines.join('\n');
}

export function useSalesNotebook(shopId: number): SalesNotebookEntry[] {
  const [entries, setEntries] = useState<SalesNotebookEntry[]>(() => readNotebookEntries(shopId));

  useEffect(() => {
    setEntries(readNotebookEntries(shopId));
    return subscribeNotebook(shopId, () => {
      setEntries(readNotebookEntries(shopId));
    });
  }, [shopId]);

  return entries;
}

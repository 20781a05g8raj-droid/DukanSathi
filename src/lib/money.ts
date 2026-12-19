export function rupeesToPaisa(value: number | string): number {
  const num = typeof value === 'string' ? Number(value.trim()) : value;
  if (!Number.isFinite(num)) {
    throw new Error('Invalid monetary amount');
  }
  return Math.round(num * 100);
}

export function paisaToRupeesNumber(paisa: number): number {
  return Math.round(paisa) / 100;
}

export function formatNPR(paisa: number, includePrefix = true): string {
  const safePaisa = Math.round(paisa || 0);
  const isNegative = safePaisa < 0;
  const absPaisa = Math.abs(safePaisa);
  const rupees = Math.floor(absPaisa / 100);
  const remPaisa = absPaisa % 100;

  const formattedInt = rupees.toLocaleString('en-US');
  const formattedDec = remPaisa > 0 ? `.${String(remPaisa).padStart(2, '0')}` : '';
  const sign = isNegative ? '-' : '';
  return `${sign}${includePrefix ? 'Rs. ' : ''}${formattedInt}${formattedDec}`;
}

export function computeLineAmountPaisa(qty: number, ratePaisa: number): number {
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Quantity must be greater than zero');
  }
  if (!Number.isInteger(ratePaisa) || ratePaisa < 0) {
    throw new Error('Rate must be a non-negative integer in paisa');
  }
  return Math.round(qty * ratePaisa);
}

export function computeLineProfitPaisa(
  qty: number,
  ratePaisa: number,
  costRatePaisa: number
): number {
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Quantity must be greater than zero');
  }
  return Math.round(qty * (ratePaisa - costRatePaisa));
}

export interface CashChangeResult {
  hasInput: boolean;
  receivedPaisa: number;
  changePaisa: number;
  shortPaisa: number;
}

export function computeCashChangePaisa(
  totalPaisa: number,
  cashReceivedRaw: string | number
): CashChangeResult {
  const safeTotal = Math.max(0, Math.round(totalPaisa || 0));
  const rawStr = typeof cashReceivedRaw === 'number' ? String(cashReceivedRaw) : cashReceivedRaw.trim();
  if (!rawStr) {
    return { hasInput: false, receivedPaisa: 0, changePaisa: 0, shortPaisa: 0 };
  }
  const parsed = Number(rawStr);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { hasInput: false, receivedPaisa: 0, changePaisa: 0, shortPaisa: 0 };
  }
  const receivedPaisa = Math.round(parsed * 100);
  const diff = receivedPaisa - safeTotal;
  return {
    hasInput: true,
    receivedPaisa,
    changePaisa: diff > 0 ? diff : 0,
    shortPaisa: diff < 0 ? Math.abs(diff) : 0,
  };
}

export function getQuickCashAmounts(totalPaisa: number): number[] {
  const safeTotal = Math.max(0, Math.round(totalPaisa || 0));
  if (safeTotal <= 0) return [];
  const totalRupees = Math.ceil(safeTotal / 100);
  const exactRupees = paisaToRupeesNumber(safeTotal);
  const suggestions = new Set<number>([exactRupees]);

  const roundBases = [50, 100, 500, 1000, 2000, 5000];
  for (const base of roundBases) {
    const rounded = Math.ceil(totalRupees / base) * base;
    if (rounded > totalRupees) {
      suggestions.add(rounded);
    }
  }
  for (const note of [500, 1000, 2000]) {
    if (note > totalRupees) {
      suggestions.add(note);
    }
  }

  return Array.from(suggestions)
    .sort((a, b) => a - b)
    .slice(0, 4);
}

export interface PartialPaymentSplit {
  paidPaisa: number;
  duePaisa: number;
  isValid: boolean;
  error?: string;
}

export function computePartialPaymentSplit(
  totalPaisa: number,
  paidNowRaw: string | number
): PartialPaymentSplit {
  const safeTotal = Math.max(0, Math.round(totalPaisa || 0));
  const rawStr = typeof paidNowRaw === 'number' ? String(paidNowRaw) : paidNowRaw.trim();
  if (!rawStr) {
    return { paidPaisa: 0, duePaisa: safeTotal, isValid: true };
  }
  const parsed = Number(rawStr);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { paidPaisa: 0, duePaisa: safeTotal, isValid: false, error: 'Enter a valid paid amount.' };
  }
  const paidPaisa = Math.round(parsed * 100);
  if (paidPaisa > safeTotal) {
    return {
      paidPaisa,
      duePaisa: 0,
      isValid: false,
      error: 'Paid amount cannot exceed the bill total.',
    };
  }
  return {
    paidPaisa,
    duePaisa: Math.max(0, safeTotal - paidPaisa),
    isValid: true,
  };
}

export type BillPaymentStatus = 'paid' | 'partial' | 'udhaar';

export interface BillPaymentState {
  status: BillPaymentStatus;
  paidPaisa: number;
  duePaisa: number;
  paidVia: 'Cash' | 'eSewa' | 'Khalti';
  hasPartialHistory: boolean;
}

export function resolveBillPaymentState(bill: {
  totalPaisa: number;
  paymentType: 'Cash' | 'eSewa' | 'Khalti' | 'Udhaar';
  paidPaisa?: number;
  duePaisa?: number;
  paidPaymentType?: 'Cash' | 'eSewa' | 'Khalti';
}): BillPaymentState {
  const total = Math.max(0, Math.round(bill.totalPaisa || 0));
  const paidVia: 'Cash' | 'eSewa' | 'Khalti' =
    bill.paidPaymentType === 'eSewa' || bill.paidPaymentType === 'Khalti'
      ? bill.paidPaymentType
      : bill.paymentType === 'eSewa' || bill.paymentType === 'Khalti'
        ? bill.paymentType
        : 'Cash';

  const hasExplicit = typeof bill.paidPaisa === 'number' || typeof bill.duePaisa === 'number';
  if (hasExplicit) {
    const rawPaid =
      typeof bill.paidPaisa === 'number'
        ? bill.paidPaisa
        : total - Math.max(0, Math.round(bill.duePaisa ?? 0));
    const paidPaisa = Math.min(total, Math.max(0, Math.round(rawPaid)));
    const duePaisa = Math.max(0, total - paidPaisa);
    const status: BillPaymentStatus =
      duePaisa === 0 ? 'paid' : paidPaisa > 0 ? 'partial' : 'udhaar';
    return {
      status,
      paidPaisa,
      duePaisa,
      paidVia,
      hasPartialHistory: bill.paymentType === 'Udhaar' || paidPaisa < total || duePaisa > 0,
    };
  }

  if (bill.paymentType === 'Udhaar') {
    return {
      status: total > 0 ? 'udhaar' : 'paid',
      paidPaisa: 0,
      duePaisa: total,
      paidVia,
      hasPartialHistory: true,
    };
  }

  return {
    status: 'paid',
    paidPaisa: total,
    duePaisa: 0,
    paidVia,
    hasPartialHistory: false,
  };
}

export interface BillAllocationCandidate {
  id: number;
  billNo: string;
  totalPaisa: number;
  paymentType: 'Cash' | 'eSewa' | 'Khalti' | 'Udhaar';
  paidPaisa?: number;
  duePaisa?: number;
  paidPaymentType?: 'Cash' | 'eSewa' | 'Khalti';
  isCancelled: boolean;
  createdAt: string;
}

export interface BillJamaAllocation<T extends BillAllocationCandidate> {
  bill: T;
  appliedPaisa: number;
  nextPaidPaisa: number;
  nextDuePaisa: number;
}

/**
 * Distributes a Jama repayment across a customer's non-cancelled unpaid bills.
 * If targetBillId / targetBillNo is supplied and matches an unpaid bill, that bill
 * is settled first; any remaining amount spills over to other unpaid bills oldest-first (FIFO).
 */
export function allocateJamaToBills<T extends BillAllocationCandidate>(params: {
  bills: T[];
  amountPaisa: number;
  targetBillId?: number | null;
  targetBillNo?: string | null;
}): { allocations: Array<BillJamaAllocation<T>>; unallocatedPaisa: number } {
  const { bills, targetBillId, targetBillNo } = params;
  let remaining = Math.max(0, Math.round(params.amountPaisa || 0));
  if (remaining === 0) {
    return { allocations: [], unallocatedPaisa: 0 };
  }

  const normalizedTargetNo = (targetBillNo || '').trim();
  const unpaid = bills
    .filter((b) => !b.isCancelled && resolveBillPaymentState(b).duePaisa > 0)
    .sort((a, b) => {
      const aTarget =
        (targetBillId && a.id === targetBillId) ||
        (normalizedTargetNo && a.billNo === normalizedTargetNo)
          ? 1
          : 0;
      const bTarget =
        (targetBillId && b.id === targetBillId) ||
        (normalizedTargetNo && b.billNo === normalizedTargetNo)
          ? 1
          : 0;
      if (aTarget !== bTarget) return bTarget - aTarget;
      if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
      return a.id - b.id;
    });

  const allocations: Array<BillJamaAllocation<T>> = [];
  for (const bill of unpaid) {
    if (remaining <= 0) break;
    const ps = resolveBillPaymentState(bill);
    const appliedPaisa = Math.min(ps.duePaisa, remaining);
    if (appliedPaisa <= 0) continue;
    const nextPaidPaisa = Math.min(bill.totalPaisa, ps.paidPaisa + appliedPaisa);
    const nextDuePaisa = Math.max(0, bill.totalPaisa - nextPaidPaisa);
    allocations.push({ bill, appliedPaisa, nextPaidPaisa, nextDuePaisa });
    remaining -= appliedPaisa;
  }

  return { allocations, unallocatedPaisa: remaining };
}


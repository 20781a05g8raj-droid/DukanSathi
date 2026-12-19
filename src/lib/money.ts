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

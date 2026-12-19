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

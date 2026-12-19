import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBillWhatsAppText,
  buildMonthlyReportWhatsAppText,
  buildUdhaarReminderWhatsAppText,
  buildWhatsAppUrl,
  calculateUdhaarBalancePaisa,
  canCancelBill,
  formatBillNo,
  generateProductSku,
  isShopPlanExpired,
  normalizeSku,
  parseBillSequence,
  validateSaleItems,
  type ProductSnapshot,
} from '../src/lib/businessRules';
import {
  allocateJamaToBills,
  computeCashChangePaisa,
  computeLineAmountPaisa,
  computeLineProfitPaisa,
  computePartialPaymentSplit,
  formatNPR,
  getQuickCashAmounts,
  resolveBillPaymentState,
  rupeesToPaisa,
} from '../src/lib/money';
import {
  detectProductAvatarCategory,
  extractProductInitials,
  getProductAvatarStyle,
} from '../src/lib/productAvatar';
import {
  formatNptMonthLabel,
  getNptDateString,
  getNptMonthString,
  getNptPrevMonthString,
} from '../src/lib/timezone';

test('integer paisa money math avoids floating-point drift', () => {
  assert.equal(rupeesToPaisa(0.1) + rupeesToPaisa(0.2), 30);
  assert.equal(rupeesToPaisa('1250.50'), 125050);
  assert.equal(formatNPR(125000), 'Rs. 1,250');
  assert.equal(formatNPR(125050), 'Rs. 1,250.50');
  assert.equal(computeLineAmountPaisa(1.5, 22000), 33000);
  assert.equal(computeLineProfitPaisa(2, 48000, 32000), 32000);
});

test('cash received & change calculator handles exact, change, short, and decimals', () => {
  // Exact user scenario: Rs. 349 bill, customer gives Rs. 500 -> Rs. 151 return
  const change = computeCashChangePaisa(34900, '500');
  assert.equal(change.hasInput, true);
  assert.equal(change.receivedPaisa, 50000);
  assert.equal(change.changePaisa, 15100);
  assert.equal(change.shortPaisa, 0);

  // Short payment: Rs. 349 bill, customer gives Rs. 300 -> Rs. 49 short
  const short = computeCashChangePaisa(34900, '300');
  assert.equal(short.changePaisa, 0);
  assert.equal(short.shortPaisa, 4900);

  // Exact payment
  const exact = computeCashChangePaisa(34900, '349');
  assert.equal(exact.hasInput, true);
  assert.equal(exact.changePaisa, 0);
  assert.equal(exact.shortPaisa, 0);

  // Decimal paisa
  const dec = computeCashChangePaisa(34950, '500');
  assert.equal(dec.changePaisa, 15050);

  // Empty input
  assert.equal(computeCashChangePaisa(34900, '').hasInput, false);

  // Quick note suggestions include exact and sensible rounded notes
  assert.deepEqual(getQuickCashAmounts(34900), [349, 350, 400, 500]);
});

test('Asia/Kathmandu date, month helpers, and date-wise bill number formatting', () => {
  // 2026-12-17T18:30:00Z is 2026-12-18 00:15 NPT (UTC+5:45)
  const utcLate = new Date('2026-12-17T18:30:00.000Z');
  assert.equal(getNptDateString(utcLate), '2026-12-18');
  assert.equal(getNptMonthString(utcLate), '2026-12');
  assert.equal(getNptPrevMonthString(utcLate), '2026-11');
  assert.equal(getNptPrevMonthString(new Date('2026-01-15T06:00:00.000Z')), '2025-12');
  assert.equal(formatNptMonthLabel('2026-12'), 'Dec 2026');
  const billNo = formatBillNo('2026-12-18', 7);
  assert.equal(billNo, '20261218-007');
  assert.equal(parseBillSequence(billNo), 7);
});

test('validateSaleItems prevents negative stock and merges duplicate cart items', () => {
  const products = new Map<number, ProductSnapshot>([
    [
      1,
      {
        id: 1,
        name: 'ORYIZON Organic Moringa Powder 250g',
        unit: 'packet',
        stock: 5,
        sellPricePaisa: 48000,
        costPricePaisa: 32000,
        isActive: true,
      },
    ],
  ]);

  const overStock = validateSaleItems(
    [
      { productId: 1, qty: 3 },
      { productId: 1, qty: 3 },
    ],
    products
  );
  assert.equal(overStock.ok, false);

  const valid = validateSaleItems([{ productId: 1, qty: 2 }], products);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.totalPaisa, 96000);
    assert.equal(valid.profitPaisa, 32000);
  }

  // Discounted selling price per unit (Rs. 450 instead of Rs. 480) updates amount and profit accurately
  const discounted = validateSaleItems([{ productId: 1, qty: 2, ratePaisa: 45000 }], products);
  assert.equal(discounted.ok, true);
  if (discounted.ok) {
    assert.equal(discounted.lines[0].ratePaisa, 45000);
    assert.equal(discounted.totalPaisa, 90000);
    assert.equal(discounted.profitPaisa, 26000); // 2 * (450 - 320)
  }

  // Negative custom rate must be rejected
  const invalidRate = validateSaleItems([{ productId: 1, qty: 1, ratePaisa: -100 }], products);
  assert.equal(invalidRate.ok, false);
});

test('calculateUdhaarBalancePaisa derives balance cleanly and ignores cancelled entries', () => {
  const balance = calculateUdhaarBalancePaisa([
    { type: 'liya', amountPaisa: 120000 },
    { type: 'jama', amountPaisa: 50000 },
    { type: 'liya', amountPaisa: 30000, isCancelled: true },
    { type: 'liya', amountPaisa: 15000 },
  ]);
  assert.equal(balance, 85000);
});

test('canCancelBill enforces owner-only, same-day, and reason rules', () => {
  assert.equal(
    canCancelBill({
      userRole: 'staff',
      billNptDate: '2026-12-17',
      todayNptDate: '2026-12-17',
      isCancelled: false,
      reason: 'Mistake',
    }).ok,
    false
  );

  assert.equal(
    canCancelBill({
      userRole: 'owner',
      billNptDate: '2026-12-16',
      todayNptDate: '2026-12-17',
      isCancelled: false,
      reason: 'Old bill',
    }).ok,
    false
  );

  assert.equal(
    canCancelBill({
      userRole: 'owner',
      billNptDate: '2026-12-17',
      todayNptDate: '2026-12-17',
      isCancelled: false,
      reason: 'ab',
    }).ok,
    false
  );

  assert.equal(
    canCancelBill({
      userRole: 'owner',
      billNptDate: '2026-12-17',
      todayNptDate: '2026-12-17',
      isCancelled: false,
      reason: 'Customer returned packet',
    }).ok,
    true
  );
});

test('plan expiry and official WhatsApp share links (including monthly report)', () => {
  assert.equal(isShopPlanExpired('2026-12-16', '2026-12-17'), true);
  assert.equal(isShopPlanExpired('2026-12-17', '2026-12-17'), false);

  const billText = buildBillWhatsAppText({
    shopName: 'ORYIZON Store',
    shopAddress: 'Birgunj',
    shopPhone: '9800000001',
    shopPan: '609842115',
    billNo: '20261217-001',
    createdAt: '2026-12-17T10:00:00.000Z',
    paymentType: 'Cash',
    totalPaisa: 48000,
    items: [
      {
        productName: 'ORYIZON Organic Moringa Powder 250g',
        qty: 1,
        unit: 'packet',
        ratePaisa: 48000,
        amountPaisa: 48000,
      },
    ],
  });
  const url = buildWhatsAppUrl('9845112233', billText);
  assert.ok(url.startsWith('https://wa.me/9779845112233?text='));

  const reminder = buildUdhaarReminderWhatsAppText({
    shopName: 'ORYIZON Store',
    shopPhone: '9800000001',
    customerName: 'Ramesh Yadav',
    balancePaisa: 85000,
  });
  assert.ok(reminder.includes('Rs. 850'));

  const monthlyText = buildMonthlyReportWhatsAppText({
    shopName: 'ORYIZON Store',
    nptMonth: '2026-12',
    totalSalePaisa: 520000,
    totalProfitPaisa: 140000,
    billCount: 12,
    cashPaisa: 300000,
    esewaPaisa: 100000,
    khaltiPaisa: 50000,
    udhaarPaisa: 70000,
    jamaMonthPaisa: 40000,
    totalUdhaarOutstandingPaisa: 85000,
  });
  assert.ok(monthlyText.includes('Dec 2026'));
  assert.ok(monthlyText.includes('Rs. 5,200'));
});

test('normalizeSku and generateProductSku produce clean unique SKUs', () => {
  assert.equal(normalizeSku('  dabur-chawan 500g '), 'DABUR-CHAWAN-500G');
  assert.equal(normalizeSku('***'), '');

  const sku1 = generateProductSku('Chyawanprash 500g', 'Dabur', []);
  assert.equal(sku1, 'DAB-001');

  const sku2 = generateProductSku('Honey 250g', 'Dabur', ['DAB-001', 'DAB-002']);
  assert.equal(sku2, 'DAB-003');

  // Falls back to product name when company is empty
  const sku3 = generateProductSku('Liv 52', '', []);
  assert.equal(sku3, 'LIV-001');
});

test('partial payment split and bill payment state handle partial, settled, overpay, and legacy bills', () => {
  // Rs. 1,000 bill, customer pays Rs. 400 now -> Rs. 600 udhaar baki
  const partial = computePartialPaymentSplit(100000, '400');
  assert.equal(partial.isValid, true);
  assert.equal(partial.paidPaisa, 40000);
  assert.equal(partial.duePaisa, 60000);

  // Blank paid now -> full udhaar
  const fullUdhaar = computePartialPaymentSplit(100000, '');
  assert.equal(fullUdhaar.isValid, true);
  assert.equal(fullUdhaar.paidPaisa, 0);
  assert.equal(fullUdhaar.duePaisa, 100000);

  // Overpayment rejected
  const overpaid = computePartialPaymentSplit(100000, '1200');
  assert.equal(overpaid.isValid, false);

  // Bill payment state resolution
  const partialState = resolveBillPaymentState({
    totalPaisa: 100000,
    paymentType: 'Udhaar',
    paidPaisa: 40000,
    duePaisa: 60000,
    paidPaymentType: 'Cash',
  });
  assert.equal(partialState.status, 'partial');
  assert.equal(partialState.paidPaisa, 40000);
  assert.equal(partialState.duePaisa, 60000);
  assert.equal(partialState.paidVia, 'Cash');
  assert.equal(partialState.hasPartialHistory, true);

  // After paying remaining Rs. 600 later
  const settledState = resolveBillPaymentState({
    totalPaisa: 100000,
    paymentType: 'Udhaar',
    paidPaisa: 100000,
    duePaisa: 0,
    paidPaymentType: 'eSewa',
  });
  assert.equal(settledState.status, 'paid');
  assert.equal(settledState.duePaisa, 0);
  assert.equal(settledState.hasPartialHistory, true);

  // Legacy Udhaar bill without explicit paid/due fields
  const legacyUdhaar = resolveBillPaymentState({
    totalPaisa: 50000,
    paymentType: 'Udhaar',
  });
  assert.equal(legacyUdhaar.status, 'udhaar');
  assert.equal(legacyUdhaar.paidPaisa, 0);
  assert.equal(legacyUdhaar.duePaisa, 50000);

  // WhatsApp receipt includes Paid & Udhaar Baki lines
  const waText = buildBillWhatsAppText({
    shopName: 'Dukaan',
    shopAddress: '',
    shopPhone: '9821863885',
    shopPan: '',
    billNo: '20261219-001',
    createdAt: '2026-12-19T10:00:00.000Z',
    paymentType: 'Udhaar',
    totalPaisa: 100000,
    paidPaisa: 40000,
    duePaisa: 60000,
    paidPaymentType: 'Cash',
    items: [{ productName: 'Rice', qty: 10, unit: 'kg', ratePaisa: 10000, amountPaisa: 100000 }],
  });
  assert.ok(waText.includes('Paid (Cash): Rs. 400'));
  assert.ok(waText.includes('Udhaar Baki: Rs. 600'));
});

test('smart product avatar detects categories, initials, and deterministic palettes', () => {
  assert.equal(detectProductAvatarCategory('Wai Wai Noodles', 'CG'), 'snack');
  assert.equal(extractProductInitials('Wai Wai Noodles'), 'WW');

  assert.equal(detectProductAvatarCategory('Basmati Rice 5kg', ''), 'grain');
  assert.equal(extractProductInitials('Basmati Rice 5kg'), 'BR');

  assert.equal(detectProductAvatarCategory('Amul Milk 1L', 'Amul'), 'dairy');
  assert.equal(detectProductAvatarCategory('Sunflower Oil', ''), 'oil');
  assert.equal(detectProductAvatarCategory('Lifebuoy Soap', ''), 'soap');
  assert.equal(detectProductAvatarCategory('Dabur Honey 250g', 'Dabur'), 'sweet');

  // Unit fallback when product name is generic
  assert.equal(detectProductAvatarCategory('Special Item', '', 'litre'), 'drink');
  assert.equal(detectProductAvatarCategory('Special Item', '', 'kg'), 'grain');

  // Deterministic style for unknown products
  const s1 = getProductAvatarStyle('Mystery Box', '');
  const s2 = getProductAvatarStyle('Mystery Box', '');
  assert.equal(s1.bgClass, s2.bgClass);
  assert.equal(s1.initials, 'MB');
});

test('allocateJamaToBills distributes Udhaar Jama FIFO and supports targeted bill priority', () => {
  const bills = [
    {
      id: 1,
      billNo: '20261218-001',
      totalPaisa: 60000,
      paymentType: 'Udhaar' as const,
      paidPaisa: 20000,
      duePaisa: 40000,
      isCancelled: false,
      createdAt: '2026-12-18T05:00:00Z',
    },
    {
      id: 2,
      billNo: '20261219-001',
      totalPaisa: 50000,
      paymentType: 'Udhaar' as const,
      paidPaisa: 0,
      duePaisa: 50000,
      isCancelled: false,
      createdAt: '2026-12-19T05:00:00Z',
    },
    {
      id: 3,
      billNo: '20261219-002',
      totalPaisa: 30000,
      paymentType: 'Udhaar' as const,
      paidPaisa: 0,
      duePaisa: 30000,
      isCancelled: true,
      createdAt: '2026-12-19T06:00:00Z',
    },
  ];

  // Auto FIFO: customer pays Rs. 700 -> settles Rs. 400 due on oldest bill #1, Rs. 300 on bill #2
  const fifo = allocateJamaToBills({ bills, amountPaisa: 70000 });
  assert.equal(fifo.allocations.length, 2);
  assert.equal(fifo.allocations[0].bill.billNo, '20261218-001');
  assert.equal(fifo.allocations[0].nextPaidPaisa, 60000);
  assert.equal(fifo.allocations[0].nextDuePaisa, 0);
  assert.equal(fifo.allocations[1].bill.billNo, '20261219-001');
  assert.equal(fifo.allocations[1].nextPaidPaisa, 30000);
  assert.equal(fifo.allocations[1].nextDuePaisa, 20000);
  assert.equal(fifo.unallocatedPaisa, 0);

  // Target specific bill #2 first, spillover to bill #1
  const targeted = allocateJamaToBills({
    bills,
    amountPaisa: 65000,
    targetBillNo: '20261219-001',
  });
  assert.equal(targeted.allocations.length, 2);
  assert.equal(targeted.allocations[0].bill.billNo, '20261219-001');
  assert.equal(targeted.allocations[0].nextDuePaisa, 0);
  assert.equal(targeted.allocations[1].bill.billNo, '20261218-001');
  assert.equal(targeted.allocations[1].appliedPaisa, 15000);
  assert.equal(targeted.allocations[1].nextDuePaisa, 25000);
  assert.equal(targeted.unallocatedPaisa, 0);

  // Overpayment leaves unallocated remainder without exceeding bill totals
  const overpay = allocateJamaToBills({ bills, amountPaisa: 120000 });
  assert.equal(overpay.unallocatedPaisa, 30000);
  assert.ok(overpay.allocations.every((a) => a.nextDuePaisa === 0));
});




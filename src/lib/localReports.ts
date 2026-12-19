import type {
  BillDTO,
  CustomerSummaryDTO,
  DailyReportDTO,
  DashboardDTO,
  LocalCustomerRecord,
  LocalUdhaarEntryRecord,
  MonthlyDayRowDTO,
  MonthlyReportDTO,
  ProductDTO,
} from './api';
import { resolveBillPaymentState } from './money';
import { getNptDateOffsetString, getNptDateString } from './timezone';

export function computeLocalDailyReport(params: {
  nptDate: string;
  bills: BillDTO[];
  customers: LocalCustomerRecord[];
  udhaarEntries: LocalUdhaarEntryRecord[];
}): DailyReportDTO {
  const { nptDate, bills, customers, udhaarEntries } = params;
  const dayBills = bills
    .filter((b) => b.nptDate === nptDate)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id));

  let billCount = 0;
  let totalSalePaisa = 0;
  let totalProfitPaisa = 0;
  const split = { Cash: 0, eSewa: 0, Khalti: 0, Udhaar: 0 };

  for (const b of dayBills) {
    if (b.isCancelled) continue;
    billCount += 1;
    const ps = resolveBillPaymentState(b);
    totalSalePaisa += ps.paidPaisa;
    totalProfitPaisa += b.profitPaisa;
    if (b.paymentType === 'Udhaar') {
      if (ps.paidPaisa > 0) split[ps.paidVia] = (split[ps.paidVia] ?? 0) + ps.paidPaisa;
      if (ps.duePaisa > 0) split.Udhaar = (split.Udhaar ?? 0) + ps.duePaisa;
    } else {
      split[b.paymentType] = (split[b.paymentType] ?? 0) + ps.paidPaisa;
    }
  }

  const { totalOutstandingPaisa } = computeLocalUdhaarSummary({ customers, udhaarEntries, todayNpt: nptDate });

  let jamaTodayPaisa = 0;
  for (const u of udhaarEntries) {
    if (u.nptDate === nptDate && u.type === 'jama') {
      jamaTodayPaisa += u.amountPaisa;
    }
  }

  return {
    nptDate,
    billCount,
    totalSalePaisa,
    totalProfitPaisa,
    split,
    totalUdhaarOutstandingPaisa: totalOutstandingPaisa,
    jamaTodayPaisa,
    bills: dayBills,
  };
}

export function computeLocalDashboard(params: {
  todayNpt?: string;
  products: ProductDTO[];
  bills: BillDTO[];
  customers: LocalCustomerRecord[];
  udhaarEntries: LocalUdhaarEntryRecord[];
}): DashboardDTO {
  const todayNpt = params.todayNpt ?? getNptDateString();
  const daily = computeLocalDailyReport({
    nptDate: todayNpt,
    bills: params.bills,
    customers: params.customers,
    udhaarEntries: params.udhaarEntries,
  });

  const lowStockProducts = params.products
    .filter((p) => p.isActive && p.stock <= p.lowStockLimit)
    .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name));

  return {
    nptDate: daily.nptDate,
    billCount: daily.billCount,
    totalSalePaisa: daily.totalSalePaisa,
    totalProfitPaisa: daily.totalProfitPaisa,
    split: daily.split,
    totalUdhaarOutstandingPaisa: daily.totalUdhaarOutstandingPaisa,
    jamaTodayPaisa: daily.jamaTodayPaisa,
    lowStockProducts,
  };
}

export function computeLocalMonthlyReport(params: {
  nptMonth: string;
  bills: BillDTO[];
  customers: LocalCustomerRecord[];
  udhaarEntries: LocalUdhaarEntryRecord[];
}): MonthlyReportDTO {
  const { nptMonth, bills, customers, udhaarEntries } = params;
  const activeMonthBills = bills.filter(
    (b) => !b.isCancelled && b.nptDate.slice(0, 7) === nptMonth
  );

  let billCount = 0;
  let totalSalePaisa = 0;
  let totalProfitPaisa = 0;
  const split = { Cash: 0, eSewa: 0, Khalti: 0, Udhaar: 0 };
  const dayMap = new Map<string, MonthlyDayRowDTO>();

  for (const b of activeMonthBills) {
    billCount += 1;
    const ps = resolveBillPaymentState(b);
    totalSalePaisa += ps.paidPaisa;
    totalProfitPaisa += b.profitPaisa;

    const existing = dayMap.get(b.nptDate) ?? {
      nptDate: b.nptDate,
      billCount: 0,
      totalSalePaisa: 0,
      totalProfitPaisa: 0,
      cashPaisa: 0,
      esewaPaisa: 0,
      khaltiPaisa: 0,
      udhaarPaisa: 0,
    };
    existing.billCount += 1;
    existing.totalSalePaisa += ps.paidPaisa;
    existing.totalProfitPaisa += b.profitPaisa;

    if (b.paymentType === 'Udhaar') {
      if (ps.paidPaisa > 0) {
        split[ps.paidVia] = (split[ps.paidVia] ?? 0) + ps.paidPaisa;
        if (ps.paidVia === 'Cash') existing.cashPaisa += ps.paidPaisa;
        if (ps.paidVia === 'eSewa') existing.esewaPaisa += ps.paidPaisa;
        if (ps.paidVia === 'Khalti') existing.khaltiPaisa += ps.paidPaisa;
      }
      if (ps.duePaisa > 0) {
        split.Udhaar = (split.Udhaar ?? 0) + ps.duePaisa;
        existing.udhaarPaisa += ps.duePaisa;
      }
    } else {
      split[b.paymentType] = (split[b.paymentType] ?? 0) + ps.paidPaisa;
      if (b.paymentType === 'Cash') existing.cashPaisa += ps.paidPaisa;
      if (b.paymentType === 'eSewa') existing.esewaPaisa += ps.paidPaisa;
      if (b.paymentType === 'Khalti') existing.khaltiPaisa += ps.paidPaisa;
    }
    dayMap.set(b.nptDate, existing);
  }

  const { totalOutstandingPaisa } = computeLocalUdhaarSummary({ customers, udhaarEntries });

  let jamaMonthPaisa = 0;
  for (const u of udhaarEntries) {
    if (u.nptDate.slice(0, 7) === nptMonth && u.type === 'jama') {
      jamaMonthPaisa += u.amountPaisa;
    }
  }

  const dailyBreakdown = Array.from(dayMap.values()).sort((a, b) =>
    a.nptDate < b.nptDate ? 1 : a.nptDate > b.nptDate ? -1 : 0
  );

  return {
    nptMonth,
    billCount,
    totalSalePaisa,
    totalProfitPaisa,
    split,
    totalUdhaarOutstandingPaisa: totalOutstandingPaisa,
    jamaMonthPaisa,
    dailyBreakdown,
  };
}

export function computeLocalUdhaarSummary(params: {
  customers: LocalCustomerRecord[];
  udhaarEntries: LocalUdhaarEntryRecord[];
  todayNpt?: string;
}): { totalOutstandingPaisa: number; customers: CustomerSummaryDTO[] } {
  const overdueCutoff = getNptDateOffsetString(-7);
  const byCust = new Map<
    number,
    { balancePaisa: number; lastEntryDate: string | null; lastLiyaDate: string | null; entryCount: number }
  >();

  for (const u of params.udhaarEntries) {
    const rec = byCust.get(u.customerId) ?? {
      balancePaisa: 0,
      lastEntryDate: null,
      lastLiyaDate: null,
      entryCount: 0,
    };
    rec.entryCount += 1;
    if (u.type === 'liya') {
      rec.balancePaisa += u.amountPaisa;
      if (!rec.lastLiyaDate || u.nptDate > rec.lastLiyaDate) {
        rec.lastLiyaDate = u.nptDate;
      }
    } else {
      rec.balancePaisa -= u.amountPaisa;
    }
    if (!rec.lastEntryDate || u.nptDate > rec.lastEntryDate) {
      rec.lastEntryDate = u.nptDate;
    }
    byCust.set(u.customerId, rec);
  }

  let totalOutstandingPaisa = 0;
  const summaries: CustomerSummaryDTO[] = [];

  for (const c of params.customers) {
    const agg = byCust.get(c.id);
    if (!agg || (agg.entryCount === 0 && agg.balancePaisa === 0)) continue;
    if (agg.balancePaisa > 0) totalOutstandingPaisa += agg.balancePaisa;
    const isOverdue = Boolean(
      agg.balancePaisa > 0 && agg.lastLiyaDate && agg.lastLiyaDate <= overdueCutoff
    );
    summaries.push({
      id: c.id,
      name: c.name,
      mobile: c.mobile,
      balancePaisa: agg.balancePaisa,
      lastEntryDate: agg.lastEntryDate,
      isOverdue,
    });
  }

  summaries.sort((a, b) => b.balancePaisa - a.balancePaisa || a.name.localeCompare(b.name));
  return { totalOutstandingPaisa, customers: summaries };
}

export function computeLocalCustomerHistory(params: {
  customerId: number;
  customers: LocalCustomerRecord[];
  udhaarEntries: LocalUdhaarEntryRecord[];
}) {
  const customer = params.customers.find((c) => c.id === params.customerId);
  if (!customer) return null;

  const entries = params.udhaarEntries
    .filter((u) => u.customerId === params.customerId)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id));

  const balancePaisa = entries.reduce(
    (sum, e) => (e.type === 'liya' ? sum + e.amountPaisa : sum - e.amountPaisa),
    0
  );

  return {
    customer: {
      id: customer.id,
      name: customer.name,
      mobile: customer.mobile,
      balancePaisa,
    },
    entries,
  };
}

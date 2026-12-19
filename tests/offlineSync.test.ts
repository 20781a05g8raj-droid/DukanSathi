import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import Database from 'better-sqlite3';
import { runMigrations } from '../db/connection';
import { seedDatabase } from '../db/seed';
import { createApp } from '../server';
import {
  computeLocalCustomerHistory,
  computeLocalDailyReport,
  computeLocalDashboard,
  computeLocalMonthlyReport,
  computeLocalUdhaarSummary,
} from '../src/lib/localReports';
import { getNptDateOffsetString, getNptDateString } from '../src/lib/timezone';

function setupTestServer() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  runMigrations(db);
  seedDatabase(db);

  const app = createApp(() => db);
  const server = http.createServer(app);
  return new Promise<{ db: Database.Database; server: http.Server; baseUrl: string }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Invalid address');
      resolve({ db, server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

class CookieClient {
  private baseUrl: string;
  private cookie = '';

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async req(path: string, init: RequestInit = {}) {
    const method = (init.method || 'GET').toUpperCase();
    const headers: Record<string, string> = {
      ...(init.headers as Record<string, string> | undefined),
    };
    if (this.cookie) headers['Cookie'] = this.cookie;
    if (method !== 'GET' && method !== 'HEAD') {
      headers['X-Requested-With'] = 'DukaanSathi';
      if (!headers['Content-Type'] && init.body) {
        headers['Content-Type'] = 'application/json';
      }
    }

    const res = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const tokenPart = setCookie.split(';')[0];
      if (tokenPart.startsWith('ds_session=')) {
        this.cookie = tokenPart;
      }
    }
    return res;
  }
}

test('Pure local report computation matches dashboard, monthly, and udhaar rules', () => {
  const today = '2026-12-18';
  const month = '2026-12';

  const products = [
    {
      id: 1,
      shopId: 1,
      name: 'Moringa Powder',
      company: 'ORYIZON',
      sku: 'ORY-001',
      photo: null,
      costPricePaisa: 30000,
      sellPricePaisa: 45000,
      stock: 3,
      lowStockLimit: 5,
      unit: 'packet' as const,
      isActive: true,
      isLowStock: true,
      createdAt: '2026-12-18T00:00:00Z',
      updatedAt: '2026-12-18T00:00:00Z',
    },
    {
      id: 2,
      shopId: 1,
      name: 'Tulsi Tea',
      company: 'Dabur',
      sku: 'DAB-001',
      photo: null,
      costPricePaisa: 10000,
      sellPricePaisa: 15000,
      stock: 20,
      lowStockLimit: 5,
      unit: 'packet' as const,
      isActive: true,
      isLowStock: false,
      createdAt: '2026-12-18T00:00:00Z',
      updatedAt: '2026-12-18T00:00:00Z',
    },
  ];

  const customers = [{ id: 10, shopId: 1, name: 'Hari Bahadur', mobile: '9841223344' }];
  const bills = [
    {
      id: -1,
      billNo: '20261218-L01',
      nptDate: today,
      customerId: null,
      customerName: '',
      customerMobile: '',
      paymentType: 'Cash' as const,
      totalPaisa: 45000,
      profitPaisa: 15000,
      createdAt: '2026-12-18T06:00:00Z',
      isCancelled: false,
      cancelReason: '',
    },
    {
      id: -2,
      billNo: '20261218-L02',
      nptDate: today,
      customerId: 10,
      customerName: 'Hari Bahadur',
      customerMobile: '9841223344',
      paymentType: 'Udhaar' as const,
      totalPaisa: 30000,
      profitPaisa: 10000,
      createdAt: '2026-12-18T07:00:00Z',
      isCancelled: false,
      cancelReason: '',
    },
    {
      id: 99,
      billNo: '20261218-001',
      nptDate: today,
      customerId: null,
      customerName: '',
      customerMobile: '',
      paymentType: 'Cash' as const,
      totalPaisa: 99900,
      profitPaisa: 50000,
      createdAt: '2026-12-18T05:00:00Z',
      isCancelled: true,
      cancelReason: 'Test cancel',
    },
  ];

  const udhaarEntries = [
    {
      id: -10,
      customerId: 10,
      billId: -2,
      billNo: '20261218-L02',
      type: 'liya' as const,
      amountPaisa: 30000,
      paymentType: 'Udhaar' as const,
      note: 'Bill 20261218-L02',
      nptDate: today,
      createdAt: '2026-12-18T07:00:00Z',
    },
    {
      id: -11,
      customerId: 10,
      billId: null,
      billNo: null,
      type: 'jama' as const,
      amountPaisa: 10000,
      paymentType: 'eSewa' as const,
      note: 'Partial',
      nptDate: today,
      createdAt: '2026-12-18T08:00:00Z',
    },
  ];

  const dash = computeLocalDashboard({ todayNpt: today, products, bills, customers, udhaarEntries });
  assert.equal(dash.billCount, 2);
  // Only actually received money counts in totalSalePaisa (Rs. 450 Cash; Rs. 300 unpaid Udhaar stays in Udhaar)
  assert.equal(dash.totalSalePaisa, 45000);
  assert.equal(dash.totalProfitPaisa, 25000);
  assert.equal(dash.split.Cash, 45000);
  assert.equal(dash.split.Udhaar, 30000);
  assert.equal(dash.totalUdhaarOutstandingPaisa, 20000);
  assert.equal(dash.jamaTodayPaisa, 10000);
  assert.equal(dash.lowStockProducts.length, 1);

  const daily = computeLocalDailyReport({ nptDate: today, bills, customers, udhaarEntries });
  assert.equal(daily.bills.length, 3); // Includes cancelled in list
  assert.equal(daily.billCount, 2); // Excludes cancelled from count

  const monthly = computeLocalMonthlyReport({ nptMonth: month, bills, customers, udhaarEntries });
  assert.equal(monthly.totalSalePaisa, 45000);
  assert.equal(monthly.jamaMonthPaisa, 10000);
  assert.equal(monthly.dailyBreakdown.length, 1);

  const udhaarSum = computeLocalUdhaarSummary({ customers, udhaarEntries });
  assert.equal(udhaarSum.totalOutstandingPaisa, 20000);
  const custHist = computeLocalCustomerHistory({ customerId: 10, customers, udhaarEntries });
  assert.equal(custHist?.customer.balancePaisa, 20000);
  assert.equal(custHist?.entries.length, 2);

  // Partial payment bill: Rs. 1,000 total, Rs. 400 paid Cash, Rs. 600 Udhaar Baki
  const partialBill = {
    id: -3,
    billNo: '20261218-L03',
    nptDate: today,
    customerId: 10,
    customerName: 'Hari Bahadur',
    customerMobile: '9841223344',
    paymentType: 'Udhaar' as const,
    totalPaisa: 100000,
    paidPaisa: 40000,
    duePaisa: 60000,
    paidPaymentType: 'Cash' as const,
    profitPaisa: 20000,
    createdAt: '2026-12-18T09:00:00Z',
    isCancelled: false,
    cancelReason: '',
  };
  const partialDaily = computeLocalDailyReport({
    nptDate: today,
    bills: [partialBill],
    customers,
    udhaarEntries: [],
  });
  assert.equal(partialDaily.totalSalePaisa, 40000);
  assert.equal(partialDaily.split.Cash, 40000);
  assert.equal(partialDaily.split.Udhaar, 60000);

  // Once the customer settles the remaining Rs. 600, totalSalePaisa becomes Rs. 1,000 and Udhaar becomes 0
  const settledBill = { ...partialBill, paidPaisa: 100000, duePaisa: 0 };
  const settledDaily = computeLocalDailyReport({
    nptDate: today,
    bills: [settledBill],
    customers,
    udhaarEntries: [],
  });
  assert.equal(settledDaily.totalSalePaisa, 100000);
  assert.equal(settledDaily.split.Cash, 100000);
  assert.equal(settledDaily.split.Udhaar, 0);
});

test('Offline sync push/pull is idempotent, resolves temp UUIDs, and recalculates stock accurately', async () => {
  const { db, server, baseUrl } = await setupTestServer();

  try {
    const admin = new CookieClient(baseUrl);
    const shopA = new CookieClient(baseUrl);
    const shopB = new CookieClient(baseUrl);

    // Unauthenticated sync rejected
    const unauthPull = await shopB.req('/api/sync/pull');
    assert.equal(unauthPull.status, 401);

    await admin.req('/api/auth/admin/claim', {
      method: 'POST',
      body: JSON.stringify({ name: 'Raaz', mobile: '9800000000', password: 'adminPassword1' }),
    });

    await admin.req('/api/admin/shops', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Everest Kirana Offline Test',
        address: 'Kathmandu',
        phone: '9800000005',
        pan: '555666777',
        plan: 'Standard',
        planExpiry: getNptDateOffsetString(30),
        ownerName: 'Keshav',
        ownerMobile: '9800000005',
        ownerPassword: 'password123',
      }),
    });

    await shopA.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9800000001', password: 'demo1234' }),
    });
    await shopB.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9800000005', password: 'password123' }),
    });

    const todayNpt = getNptDateString();
    const nowIso = new Date().toISOString();

    const prodUuid = '11111111-1111-4111-8111-111111111111';
    const purUuid = '22222222-2222-4222-8222-222222222222';
    const billUuid = '33333333-3333-4333-8333-333333333333';
    const jamaUuid = '44444444-4444-4444-8444-444444444444';

    const syncBatch = [
      {
        clientUuid: prodUuid,
        opType: 'product_create',
        createdAt: nowIso,
        nptDate: todayNpt,
        payload: {
          name: 'Offline Honey Jar',
          costPrice: 300,
          sellPrice: 450,
          stock: 10,
          lowStockLimit: 3,
          unit: 'piece',
          photo: null,
        },
      },
      {
        clientUuid: purUuid,
        opType: 'purchase_create',
        createdAt: nowIso,
        nptDate: todayNpt,
        payload: {
          productClientUuid: prodUuid,
          supplierName: 'Mountain Bee',
          qty: 5,
          costPrice: 310,
        },
      },
      {
        clientUuid: billUuid,
        opType: 'bill_create',
        createdAt: nowIso,
        nptDate: todayNpt,
        payload: {
          paymentType: 'Udhaar',
          customerName: 'Nabin Rai',
          customerMobile: '9841001122',
          items: [{ productClientUuid: prodUuid, qty: 4 }],
        },
      },
      {
        clientUuid: jamaUuid,
        opType: 'jama_create',
        createdAt: nowIso,
        nptDate: todayNpt,
        payload: {
          customerMobile: '9841001122',
          amount: 500,
          paymentType: 'Cash',
          note: 'Offline jama',
        },
      },
    ];

    const push1Res = await shopB.req('/api/sync/push', {
      method: 'POST',
      body: JSON.stringify({ items: syncBatch }),
    });
    assert.equal(push1Res.status, 200);
    const push1Json = (await push1Res.json()) as {
      results: Array<{ clientUuid: string; status: string; billNo?: string }>;
    };
    assert.equal(push1Json.results.length, 4);
    assert.ok(push1Json.results.every((r) => r.status === 'synced'));
    assert.ok(push1Json.results[2].billNo?.startsWith(todayNpt.replace(/-/g, '')));

    // Re-push exact same batch -> must be idempotent (already_synced, NO duplicate bill/stock deduction)
    const push2Res = await shopB.req('/api/sync/push', {
      method: 'POST',
      body: JSON.stringify({ items: syncBatch }),
    });
    assert.equal(push2Res.status, 200);
    const push2Json = (await push2Res.json()) as {
      results: Array<{ clientUuid: string; status: string }>;
    };
    assert.ok(push2Json.results.every((r) => r.status === 'already_synced'));

    // Pull full snapshot for Shop B and verify exact balances & recalculated stock (10 + 5 - 4 = 11)
    const pullBRes = await shopB.req('/api/sync/pull');
    assert.equal(pullBRes.status, 200);
    const pullB = (await pullBRes.json()) as {
      products: Array<{ name: string; stock: number; costPricePaisa: number }>;
      bills: Array<{ totalPaisa: number; items: Array<{ qty: number }> }>;
      udhaarEntries: Array<{ type: string; amountPaisa: number }>;
    };
    assert.equal(pullB.products.length, 1);
    assert.equal(pullB.products[0].stock, 11);
    assert.equal(pullB.products[0].costPricePaisa, 31000);
    assert.equal(pullB.bills.length, 1);
    assert.equal(pullB.bills[0].totalPaisa, 180000); // 4 * Rs. 450 = Rs. 1,800
    assert.equal(pullB.udhaarEntries.length, 2); // 1 liya (1800) + 1 jama (500)

    // Cross-shop isolation: Shop A pull must NOT contain Shop B's 'Offline Honey Jar'
    const pullARes = await shopA.req('/api/sync/pull');
    const pullA = (await pullARes.json()) as { products: Array<{ name: string }> };
    assert.equal(pullA.products.some((p) => p.name === 'Offline Honey Jar'), false);

    // Offline bill created with a discounted selling price (Rs. 400 instead of Rs. 450)
    const discountedBillUuid = '55555555-5555-4555-8555-555555555555';
    const discPushRes = await shopB.req('/api/sync/push', {
      method: 'POST',
      body: JSON.stringify({
        items: [
          {
            clientUuid: discountedBillUuid,
            opType: 'bill_create',
            createdAt: nowIso,
            nptDate: todayNpt,
            payload: {
              paymentType: 'Cash',
              customerName: '',
              customerMobile: '',
              items: [{ productClientUuid: prodUuid, qty: 2, ratePaisa: 40000 }],
            },
          },
        ],
      }),
    });
    assert.equal(discPushRes.status, 200);
    const pullB2 = (await (await shopB.req('/api/sync/pull')).json()) as {
      bills: Array<{
        totalPaisa: number;
        profitPaisa: number;
        items: Array<{ ratePaisa: number; amountPaisa: number }>;
      }>;
    };
    const latestSynced = pullB2.bills[0];
    assert.equal(latestSynced.totalPaisa, 80000); // 2 * Rs. 400 = Rs. 800
    assert.equal(latestSynced.profitPaisa, 18000); // 2 * (400 - 310) = Rs. 180
    assert.equal(latestSynced.items[0].ratePaisa, 40000);

    // Direct online POST /api/bills with discounted price and recordType: 'record' works identically
    const pullBProducts = (await (await shopB.req('/api/products')).json()) as {
      products: Array<{ id: number; company: string; sku: string }>;
    };
    const prodId = pullBProducts.products[0].id;
    const directRes = await shopB.req('/api/bills', {
      method: 'POST',
      body: JSON.stringify({
        paymentType: 'Cash',
        recordType: 'record',
        customerName: 'Raju Cash Record',
        items: [{ productId: prodId, qty: 1, ratePaisa: 42000 }],
      }),
    });
    assert.equal(directRes.status, 201);
    const directJson = (await directRes.json()) as {
      bill: {
        totalPaisa: number;
        profitPaisa: number;
        recordType: string;
        customerName: string;
        items: Array<{ ratePaisa: number }>;
      };
    };
    assert.equal(directJson.bill.totalPaisa, 42000);
    assert.equal(directJson.bill.profitPaisa, 11000); // 420 - 310
    assert.equal(directJson.bill.recordType, 'record');
    assert.equal(directJson.bill.customerName, 'Raju Cash Record');
    assert.equal(directJson.bill.items[0].ratePaisa, 42000);

    // Company + Auto-SKU + Duplicate SKU rejection (409)
    const daburCreate = await shopB.req('/api/products', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Dabur Chyawanprash 500g',
        company: 'Dabur',
        costPrice: 300,
        sellPrice: 380,
        stock: 15,
        lowStockLimit: 3,
        unit: 'piece',
        photo: null,
      }),
    });
    assert.equal(daburCreate.status, 201);
    const daburJson = (await daburCreate.json()) as {
      product: { id: number; company: string; sku: string };
    };
    assert.equal(daburJson.product.company, 'Dabur');
    assert.equal(daburJson.product.sku, 'DAB-001');

    // Creating another product with the same SKU online returns 409
    const dupSkuRes = await shopB.req('/api/products', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Dabur Red Paste',
        company: 'Dabur',
        sku: 'DAB-001',
        costPrice: 80,
        sellPrice: 100,
        stock: 10,
        lowStockLimit: 2,
        unit: 'piece',
        photo: null,
      }),
    });
    assert.equal(dupSkuRes.status, 409);

    // Offline product_create with colliding SKU auto-resolves during /api/sync/push
    const offlineDupSkuUuid = '66666666-6666-4666-8666-666666666666';
    const offlineRecordBillUuid = '77777777-7777-4777-8777-777777777777';
    const syncRes3 = await shopB.req('/api/sync/push', {
      method: 'POST',
      body: JSON.stringify({
        items: [
          {
            clientUuid: offlineDupSkuUuid,
            opType: 'product_create',
            createdAt: nowIso,
            nptDate: todayNpt,
            payload: {
              name: 'Dabur Lal Dant Manjan',
              company: 'Dabur',
              sku: 'DAB-001',
              costPrice: 70,
              sellPrice: 95,
              stock: 8,
              lowStockLimit: 2,
              unit: 'piece',
              photo: null,
            },
          },
          {
            clientUuid: offlineRecordBillUuid,
            opType: 'bill_create',
            createdAt: nowIso,
            nptDate: todayNpt,
            payload: {
              paymentType: 'eSewa',
              recordType: 'record',
              customerName: 'Sita Medicine Record',
              customerMobile: '',
              items: [{ productClientUuid: offlineDupSkuUuid, qty: 2 }],
            },
          },
        ],
      }),
    });
    assert.equal(syncRes3.status, 200);
    const syncJson3 = (await syncRes3.json()) as {
      results: Array<{ status: string }>;
    };
    assert.ok(syncJson3.results.every((r) => r.status === 'synced'));

    const pullB3 = (await (await shopB.req('/api/sync/pull')).json()) as {
      products: Array<{ name: string; company: string; sku: string; stock: number }>;
      bills: Array<{ recordType: string; customerName: string }>;
    };
    const manjan = pullB3.products.find((p) => p.name === 'Dabur Lal Dant Manjan')!;
    assert.equal(manjan.company, 'Dabur');
    assert.equal(manjan.sku, 'DAB-002');
    assert.equal(manjan.stock, 6);
    assert.equal(
      pullB3.bills.some((b) => b.recordType === 'record' && b.customerName === 'Sita Medicine Record'),
      true
    );
  } finally {
    server.close();
    db.close();
  }
});

import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import Database from 'better-sqlite3';
import { runMigrations } from '../db/connection';
import { seedDatabase } from '../db/seed';
import { createApp } from '../server';
import { getNptDateOffsetString, getNptDateString } from '../src/lib/timezone';

function setupTestServer(options?: Parameters<typeof createApp>[1]) {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  runMigrations(db);
  seedDatabase(db);

  const app = createApp(() => db, options);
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

test('End-to-end API rules: isolation, profit snapshot, stock, udhaar, bill cancel, PDF, admin lock', async () => {
  const { db, server, baseUrl } = await setupTestServer();

  try {
    const admin = new CookieClient(baseUrl);
    const shopA = new CookieClient(baseUrl);
    const shopB = new CookieClient(baseUrl);

    // 1. Claim Super Admin (first-run bootstrap) & verify second claim is locked
    const claim1 = await admin.req('/api/auth/admin/claim', {
      method: 'POST',
      body: JSON.stringify({ name: 'Raaz', mobile: '9800000000', password: 'adminPassword1' }),
    });
    assert.equal(claim1.status, 201);

    const claim2 = await admin.req('/api/auth/admin/claim', {
      method: 'POST',
      body: JSON.stringify({ name: 'Attacker', mobile: '9800000099', password: 'hackPassword' }),
    });
    assert.equal(claim2.status, 409);

    // 2. Super Admin creates Shop B
    const createShopB = await admin.req('/api/admin/shops', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Himalayan General Store',
        address: 'Pokhara',
        phone: '9800000002',
        pan: '111222333',
        plan: 'Basic',
        planExpiry: getNptDateOffsetString(30),
        ownerName: 'Suman Gurung',
        ownerMobile: '9800000002',
        ownerPassword: 'shopBPassword',
      }),
    });
    assert.equal(createShopB.status, 201);

    // 3. Log in Shop A (seeded demo shop) & Shop B
    const loginA = await shopA.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9800000001', password: 'demo1234' }),
    });
    assert.equal(loginA.status, 200);

    const loginB = await shopB.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9800000002', password: 'shopBPassword' }),
    });
    assert.equal(loginB.status, 200);

    // Shop A cannot access Super Admin endpoints
    const nonAdminCall = await shopA.req('/api/admin/shops');
    assert.equal(nonAdminCall.status, 403);

    // 4. Shop B adds a product & makes a sale; verify Shop A cannot see or touch Shop B's records
    const createProdB = await shopB.req('/api/products', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Pokhara Honey 500g',
        costPrice: 400,
        sellPrice: 600,
        stock: 10,
        lowStockLimit: 2,
        unit: 'piece',
        photo: null,
      }),
    });
    assert.equal(createProdB.status, 201);
    const prodBJson = (await createProdB.json()) as { product: { id: number } };
    const prodBId = prodBJson.product.id;

    // Cross-tenant isolation: Shop A trying to edit or purchase Shop B's product -> 404
    const crossEdit = await shopA.req(`/api/products/${prodBId}`, {
      method: 'PATCH',
      body: JSON.stringify({ sellPrice: 1 }),
    });
    assert.equal(crossEdit.status, 404);

    // Shop B creates an Udhaar bill
    const failUdhaar = await shopB.req('/api/bills', {
      method: 'POST',
      body: JSON.stringify({
        items: [{ productId: prodBId, qty: 2 }],
        paymentType: 'Udhaar',
        customerName: '',
        customerMobile: '',
      }),
    });
    assert.equal(failUdhaar.status, 400);

    const billBRes = await shopB.req('/api/bills', {
      method: 'POST',
      body: JSON.stringify({
        items: [{ productId: prodBId, qty: 2 }],
        paymentType: 'Udhaar',
        customerName: 'Kiran Thapa',
        customerMobile: '9812345678',
      }),
    });
    assert.equal(billBRes.status, 201);
    const billBJson = (await billBRes.json()) as {
      bill: { id: number; totalPaisa: number; profitPaisa: number; customerId: number };
    };
    assert.equal(billBJson.bill.totalPaisa, 120000); // Rs. 1,200
    assert.equal(billBJson.bill.profitPaisa, 40000); // Rs. 400

    // Cross-tenant isolation: Shop A trying to read Shop B's bill or PDF -> 404
    const crossBill = await shopA.req(`/api/bills/${billBJson.bill.id}`);
    assert.equal(crossBill.status, 404);
    const crossPdf = await shopA.req(`/api/bills/${billBJson.bill.id}/pdf`);
    assert.equal(crossPdf.status, 404);

    // 5. Profit Snapshot Rule: changing Shop B product's cost & sell price must NOT alter existing bill/report profit
    const updateProdB = await shopB.req(`/api/products/${prodBId}`, {
      method: 'PATCH',
      body: JSON.stringify({ costPrice: 550, sellPrice: 700 }),
    });
    assert.equal(updateProdB.status, 200);

    const todayNpt = getNptDateString();
    const reportB1 = await (await shopB.req(`/api/reports/daily?date=${todayNpt}`)).json() as {
      totalSalePaisa: number;
      totalProfitPaisa: number;
    };
    assert.equal(reportB1.totalSalePaisa, 120000);
    assert.equal(reportB1.totalProfitPaisa, 40000);

    // 6. Stock Integrity: cannot oversell remaining 8 units
    const oversell = await shopB.req('/api/bills', {
      method: 'POST',
      body: JSON.stringify({
        items: [{ productId: prodBId, qty: 9 }],
        paymentType: 'Cash',
      }),
    });
    assert.equal(oversell.status, 400);

    // Purchase entry increases stock & updates cost price
    const purchaseRes = await shopB.req(`/api/products/${prodBId}/purchase`, {
      method: 'POST',
      body: JSON.stringify({ supplierName: 'Hill Apiary', qty: 5, costPrice: 450 }),
    });
    assert.equal(purchaseRes.status, 201);
    const purchaseJson = (await purchaseRes.json()) as {
      product: { stock: number; costPricePaisa: number };
    };
    assert.equal(purchaseJson.product.stock, 13); // 10 - 2 + 5
    assert.equal(purchaseJson.product.costPricePaisa, 45000);

    // 7. Udhaar Jama & Balance check
    const custList1 = await (await shopB.req('/api/udhaar/customers')).json() as {
      totalOutstandingPaisa: number;
    };
    assert.equal(custList1.totalOutstandingPaisa, 120000);

    const jamaRes = await shopB.req(`/api/udhaar/customers/${billBJson.bill.customerId}/jama`, {
      method: 'POST',
      body: JSON.stringify({ amount: 500, paymentType: 'eSewa', note: 'Part payment' }),
    });
    assert.equal(jamaRes.status, 201);

    const custList2 = await (await shopB.req('/api/udhaar/customers')).json() as {
      totalOutstandingPaisa: number;
    };
    assert.equal(custList2.totalOutstandingPaisa, 70000); // 1200 - 500 = Rs. 700

    // 8. PDF Endpoints return valid %PDF- documents
    const billPdfRes = await shopB.req(`/api/bills/${billBJson.bill.id}/pdf`);
    assert.equal(billPdfRes.status, 200);
    assert.equal(billPdfRes.headers.get('content-type'), 'application/pdf');
    const billPdfBuf = Buffer.from(await billPdfRes.arrayBuffer());
    assert.ok(billPdfBuf.subarray(0, 5).toString('ascii').startsWith('%PDF-'));

    const dailyPdfRes = await shopB.req(`/api/reports/daily/pdf?date=${todayNpt}`);
    assert.equal(dailyPdfRes.status, 200);
    const dailyPdfBuf = Buffer.from(await dailyPdfRes.arrayBuffer());
    assert.ok(dailyPdfBuf.subarray(0, 5).toString('ascii').startsWith('%PDF-'));

    // 8b. Monthly Hisaab JSON & Monthly PDF (scoped strictly to Shop B)
    const todayMonthNpt = todayNpt.slice(0, 7);
    const monthlyRes = await shopB.req(`/api/reports/monthly?month=${todayMonthNpt}`);
    assert.equal(monthlyRes.status, 200);
    const monthlyJson = (await monthlyRes.json()) as {
      nptMonth: string;
      billCount: number;
      totalSalePaisa: number;
      jamaMonthPaisa: number;
      dailyBreakdown: Array<{ nptDate: string; totalSalePaisa: number }>;
    };
    assert.equal(monthlyJson.nptMonth, todayMonthNpt);
    assert.equal(monthlyJson.billCount, 1);
    assert.equal(monthlyJson.totalSalePaisa, 120000);
    assert.equal(monthlyJson.jamaMonthPaisa, 50000);
    assert.equal(monthlyJson.dailyBreakdown.length, 1);

    const monthlyPdfRes = await shopB.req(`/api/reports/monthly/pdf?month=${todayMonthNpt}`);
    assert.equal(monthlyPdfRes.status, 200);
    const monthlyPdfBuf = Buffer.from(await monthlyPdfRes.arrayBuffer());
    assert.ok(monthlyPdfBuf.subarray(0, 5).toString('ascii').startsWith('%PDF-'));

    // 8c. Super Admin can inspect ALL registered shops' data; Shopkeepers get 403 on Admin endpoints
    const adminShopsFull = await (await admin.req('/api/admin/shops')).json() as {
      shops: Array<{ id: number; name: string; monthSalePaisa: number; udhaarOutstandingPaisa: number }>;
      platformSummary: { totalShops: number; monthSalePaisa: number; totalUdhaarOutstandingPaisa: number };
    };
    const shopBEntry = adminShopsFull.shops.find((s) => s.name === 'Himalayan General Store')!;
    assert.equal(adminShopsFull.platformSummary.totalShops >= 2, true);
    assert.equal(shopBEntry.monthSalePaisa, 120000);
    assert.equal(shopBEntry.udhaarOutstandingPaisa, 70000);

    // Shop A cannot inspect Shop B via Admin endpoint -> 403
    const shopATryAdminOverview = await shopA.req(`/api/admin/shops/${shopBEntry.id}/overview`);
    assert.equal(shopATryAdminOverview.status, 403);

    // Super Admin inspects Shop B overview, products, bills, udhaar, and PDFs -> 200
    const adminOvRes = await admin.req(`/api/admin/shops/${shopBEntry.id}/overview?date=${todayNpt}&month=${todayMonthNpt}`);
    assert.equal(adminOvRes.status, 200);
    const adminOvJson = (await adminOvRes.json()) as {
      monthlySummary: { totalSalePaisa: number; billCount: number };
    };
    assert.equal(adminOvJson.monthlySummary.totalSalePaisa, 120000);

    const adminProdsRes = await admin.req(`/api/admin/shops/${shopBEntry.id}/products`);
    assert.equal(adminProdsRes.status, 200);
    const adminBillsRes = await admin.req(`/api/admin/shops/${shopBEntry.id}/bills`);
    assert.equal(adminBillsRes.status, 200);
    const adminUdhaarRes = await admin.req(`/api/admin/shops/${shopBEntry.id}/udhaar`);
    assert.equal(adminUdhaarRes.status, 200);
    const adminUdhaarJson = (await adminUdhaarRes.json()) as { totalOutstandingPaisa: number };
    assert.equal(adminUdhaarJson.totalOutstandingPaisa, 70000);

    const adminMonthlyPdfRes = await admin.req(`/api/admin/shops/${shopBEntry.id}/reports/monthly/pdf?month=${todayMonthNpt}`);
    assert.equal(adminMonthlyPdfRes.status, 200);
    const adminMonthlyPdfBuf = Buffer.from(await adminMonthlyPdfRes.arrayBuffer());
    assert.ok(adminMonthlyPdfBuf.subarray(0, 5).toString('ascii').startsWith('%PDF-'));

    // 9. Owner Same-Day Bill Cancellation: restores stock, reverts linked udhaar, excludes from totals
    const cancelRes = await shopB.req(`/api/bills/${billBJson.bill.id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Wrong customer entry' }),
    });
    assert.equal(cancelRes.status, 200);

    const prodsAfterCancel = await (await shopB.req('/api/products')).json() as {
      products: Array<{ id: number; stock: number }>;
    };
    assert.equal(prodsAfterCancel.products.find((p) => p.id === prodBId)?.stock, 15); // 13 + 2 restored

    const reportAfterCancel = await (await shopB.req(`/api/reports/daily?date=${todayNpt}`)).json() as {
      billCount: number;
      totalSalePaisa: number;
      bills: Array<{ id: number; isCancelled: boolean }>;
    };
    assert.equal(reportAfterCancel.billCount, 0);
    assert.equal(reportAfterCancel.totalSalePaisa, 0);
    assert.equal(reportAfterCancel.bills[0].isCancelled, true);

    // 10. Super Admin deactivates Shop B -> Shop B blocked cleanly
    const adminShops = await (await admin.req('/api/admin/shops')).json() as {
      shops: Array<{ id: number; name: string }>;
    };
    const shopBId = adminShops.shops.find((s) => s.name === 'Himalayan General Store')!.id;

    const pauseRes = await admin.req(`/api/admin/shops/${shopBId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(pauseRes.status, 200);

    const blockedReq = await shopB.req('/api/products');
    assert.equal(blockedReq.status, 403);

    const blockedLogin = await shopB.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9800000002', password: 'shopBPassword' }),
    });
    assert.equal(blockedLogin.status, 403);
  } finally {
    server.close();
    db.close();
  }
});

test('Super Admin Google login, role-scoped loginMode, and Admin ID & Password update', async () => {
  const { db, server, baseUrl } = await setupTestServer({
    verifyGoogleAdminToken: async (token) => {
      if (token === 'valid-admin-google-token') {
        return {
          uid: 'google-admin-1',
          email: '20781a05g8raj@gmail.com',
          name: 'Raaz Admin',
        };
      }
      return null;
    },
  });

  try {
    const admin = new CookieClient(baseUrl);
    const shopOwner = new CookieClient(baseUrl);

    // 1. Unauthorized Google token rejected
    const badGoogle = await admin.req('/api/auth/admin/google', {
      method: 'POST',
      body: JSON.stringify({ idToken: 'untrusted-token' }),
    });
    assert.equal(badGoogle.status, 403);

    // 2. Valid Google token bootstraps Super Admin session cleanly
    const goodGoogle = await admin.req('/api/auth/admin/google', {
      method: 'POST',
      body: JSON.stringify({ idToken: 'valid-admin-google-token' }),
    });
    assert.equal(goodGoogle.status, 200);
    const googleJson = (await goodGoogle.json()) as { user: { role: string; mobile: string } };
    assert.equal(googleJson.user.role, 'admin');
    assert.equal(googleJson.user.mobile, '9800000000');

    // 3. Shop owner cannot access /api/admin/account
    const shopLogin = await shopOwner.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9800000001', password: 'demo1234', loginMode: 'shop' }),
    });
    assert.equal(shopLogin.status, 200);

    const shopCrossAccount = await shopOwner.req('/api/admin/account');
    assert.equal(shopCrossAccount.status, 403);

    // Shopkeeper trying to log in via Admin tab -> 403
    const wrongAdminLogin = await new CookieClient(baseUrl).req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9800000001', password: 'demo1234', loginMode: 'admin' }),
    });
    assert.equal(wrongAdminLogin.status, 403);

    // 4. Google-bootstrapped Admin sets Mobile ID & initial password
    const accRes = await admin.req('/api/admin/account');
    assert.equal(accRes.status, 200);
    const accJson = (await accRes.json()) as { account: { hasPassword: boolean; mobile: string } };
    assert.equal(accJson.account.hasPassword, false);

    // Cannot steal shopkeeper mobile ID
    const conflictRes = await admin.req('/api/admin/account', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Raaz Super Admin',
        mobile: '9800000001',
        newPassword: 'superPass123',
      }),
    });
    assert.equal(conflictRes.status, 409);

    const updateRes = await admin.req('/api/admin/account', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Raaz Super Admin',
        mobile: '9811111111',
        newPassword: 'superPass123',
      }),
    });
    assert.equal(updateRes.status, 200);

    // 5. Log in with new Mobile ID & Password (rejected on shop tab, allowed on admin tab)
    const adminOnShopTab = await new CookieClient(baseUrl).req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9811111111', password: 'superPass123', loginMode: 'shop' }),
    });
    assert.equal(adminOnShopTab.status, 403);

    const adminOnAdminTab = await new CookieClient(baseUrl).req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9811111111', password: 'superPass123', loginMode: 'admin' }),
    });
    assert.equal(adminOnAdminTab.status, 200);

    // 6. Updating password requires currentPassword OR Google token verification once password is set
    const failNoCurr = await admin.req('/api/admin/account', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Raaz Super Admin',
        mobile: '9811111111',
        newPassword: 'newPass456',
      }),
    });
    assert.equal(failNoCurr.status, 400);

    const okViaGoogleReauth = await admin.req('/api/admin/account', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Raaz Super Admin',
        mobile: '9800000000',
        newPassword: 'newPass456',
        googleIdToken: 'valid-admin-google-token',
      }),
    });
    assert.equal(okViaGoogleReauth.status, 200);

    const oldLoginFail = await new CookieClient(baseUrl).req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9811111111', password: 'superPass123', loginMode: 'admin' }),
    });
    assert.equal(oldLoginFail.status, 401);

    const newLoginOk = await new CookieClient(baseUrl).req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: '9800000000', password: 'newPass456', loginMode: 'admin' }),
    });
    assert.equal(newLoginOk.status, 200);
  } finally {
    server.close();
    db.close();
  }
});


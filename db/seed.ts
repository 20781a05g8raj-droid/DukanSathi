import bcrypt from 'bcryptjs';
import type Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { formatBillNo, isValidNepaliMobile, normalizeNepaliMobile } from '../src/lib/businessRules';
import { computeLineAmountPaisa, computeLineProfitPaisa } from '../src/lib/money';
import { getNptDateOffsetString, getNptDateString, getNptYesterdayString } from '../src/lib/timezone';

function ensureSeedSvgAssets(): void {
  const dir = path.resolve(process.cwd(), 'public/seed-products');
  fs.mkdirSync(dir, { recursive: true });

  const assets: Array<{ filename: string; bg: string; accent: string; title: string; sub: string; icon: string }> = [
    {
      filename: 'moringa.svg',
      bg: '#ECFDF5',
      accent: '#15803D',
      title: 'MORINGA',
      sub: '250g Organic',
      icon: '<path d="M100 54C78 72 68 96 74 122C100 120 124 102 132 76C122 66 112 58 100 54Z" fill="#15803D"/><path d="M98 62C90 84 86 104 88 128" stroke="#ECFDF5" stroke-width="4" stroke-linecap="round"/>',
    },
    {
      filename: 'ashwagandha.svg',
      bg: '#FEF3C7',
      accent: '#B45309',
      title: 'ASHWAGANDHA',
      sub: '200g Churna',
      icon: '<rect x="74" y="54" width="52" height="72" rx="10" fill="#B45309"/><rect x="82" y="42" width="36" height="14" rx="4" fill="#78350F"/><circle cx="100" cy="90" r="14" fill="#FEF3C7"/>',
    },
    {
      filename: 'chyawanprash.svg',
      bg: '#FFF7ED',
      accent: '#C2410C',
      title: 'CHYAWANPRASH',
      sub: '500g Jar',
      icon: '<rect x="70" y="58" width="60" height="68" rx="14" fill="#C2410C"/><rect x="78" y="44" width="44" height="16" rx="5" fill="#7C2D12"/><path d="M84 92H116" stroke="#FFF7ED" stroke-width="6" stroke-linecap="round"/>',
    },
    {
      filename: 'triphala.svg',
      bg: '#F0FDF4',
      accent: '#166534',
      title: 'TRIPHALA',
      sub: '100g Powder',
      icon: '<circle cx="84" cy="92" r="16" fill="#166534"/><circle cx="116" cy="92" r="16" fill="#22C55E"/><circle cx="100" cy="68" r="16" fill="#14532D"/>',
    },
    {
      filename: 'mustard-oil.svg',
      bg: '#FEFCE8',
      accent: '#CA8A04',
      title: 'MUSTARD OIL',
      sub: '1 Litre Bottle',
      icon: '<path d="M88 42H112V58L124 72V124C124 128 120 132 116 132H84C80 132 76 128 76 124V72L88 58V42Z" fill="#CA8A04"/><rect x="86" y="84" width="28" height="24" rx="4" fill="#FEFCE8"/>',
    },
    {
      filename: 'rice.svg',
      bg: '#F8FAFC',
      accent: '#334155',
      title: 'JEERA RICE',
      sub: '5 kg Pack',
      icon: '<rect x="68" y="50" width="64" height="80" rx="12" fill="#334155"/><path d="M82 82C92 72 108 72 118 82C108 92 92 92 82 82Z" fill="#F8FAFC"/>',
    },
    {
      filename: 'tulsi-tea.svg',
      bg: '#ECFDF5',
      accent: '#047857',
      title: 'TULSI TEA',
      sub: '25 Tea Bags',
      icon: '<rect x="68" y="64" width="64" height="58" rx="8" fill="#047857"/><path d="M90 50C90 42 110 42 110 50" stroke="#047857" stroke-width="5" stroke-linecap="round"/><circle cx="100" cy="93" r="12" fill="#ECFDF5"/>',
    },
    {
      filename: 'amla-juice.svg',
      bg: '#F7FEE7',
      accent: '#4D7C0F',
      title: 'AMLA JUICE',
      sub: '1 Litre',
      icon: '<path d="M88 42H112V56L120 68V124C120 128 116 132 112 132H88C84 132 80 128 80 124V68L88 56V42Z" fill="#4D7C0F"/><circle cx="100" cy="96" r="13" fill="#F7FEE7"/>',
    },
  ];

  for (const a of assets) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 170" fill="none">
  <rect width="200" height="170" rx="16" fill="${a.bg}"/>
  ${a.icon}
  <text x="100" y="148" text-anchor="middle" font-family="sans-serif" font-size="11" font-weight="700" fill="${a.accent}">${a.title}</text>
  <text x="100" y="162" text-anchor="middle" font-family="sans-serif" font-size="10" font-weight="500" fill="#475569">${a.sub}</text>
</svg>`;
    const target = path.join(dir, a.filename);
    if (!fs.existsSync(target)) {
      fs.writeFileSync(target, svg, 'utf8');
    }
  }
}

export function syncEnvSuperAdmin(db: Database.Database): void {
  const normalizedEnvMobile = normalizeNepaliMobile(process.env.SUPER_ADMIN_MOBILE || '9811110703');
  const envMobile = isValidNepaliMobile(normalizedEnvMobile) ? normalizedEnvMobile : '9811110703';
  const envPassword = process.env.SUPER_ADMIN_PASSWORD?.trim();
  if (!envPassword) return;

  const existingAdmin = db.prepare("SELECT id, mobile FROM users WHERE role = 'admin' LIMIT 1").get() as
    | { id: number; mobile: string }
    | undefined;
  const hash = bcrypt.hashSync(envPassword, 10);

  if (existingAdmin) {
    db.prepare('UPDATE users SET mobile = ?, password_hash = ?, is_active = 1 WHERE id = ?').run(
      envMobile,
      hash,
      existingAdmin.id
    );
  } else {
    db.prepare(
      "INSERT INTO users (shop_id, name, mobile, password_hash, role, is_active, created_at) VALUES (NULL, 'Raaz (Super Admin)', ?, ?, 'admin', 1, ?)"
    ).run(envMobile, hash, new Date().toISOString());
  }
}

export function seedDatabase(db: Database.Database): { seeded: boolean } {
  ensureSeedSvgAssets();
  syncEnvSuperAdmin(db);

  const existingShop = db.prepare('SELECT id FROM shops LIMIT 1').get() as { id: number } | undefined;
  if (existingShop) {
    return { seeded: false };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const todayNpt = getNptDateString(now);
  const yesterdayNpt = getNptYesterdayString(now);
  const expiryNpt = getNptDateOffsetString(90, now);

  const runSeed = db.transaction(() => {
    // 1. Demo Shop
    const shopRes = db
      .prepare(
        `INSERT INTO shops (name, address, phone, pan, logo, plan, plan_expiry, is_active, language, created_at, updated_at)
         VALUES (?, ?, ?, ?, NULL, 'Standard', ?, 1, 'ne', ?, ?)`
      )
      .run(
        'ORYIZON Herbal & Kirana Store',
        'Adarsha Nagar, Birgunj-10, Parsa',
        '9800000001',
        '609842115',
        expiryNpt,
        nowIso,
        nowIso
      );
    const shopId = Number(shopRes.lastInsertRowid);

    // 2. Demo Shop Owner (9800000001 / demo1234)
    const ownerHash = bcrypt.hashSync('demo1234', 10);
    const ownerRes = db
      .prepare(
        `INSERT INTO users (shop_id, name, mobile, password_hash, role, is_active, created_at)
         VALUES (?, ?, ?, ?, 'owner', 1, ?)`
      )
      .run(shopId, 'Ramesh Prasad (Owner)', '9800000001', ownerHash, nowIso);
    const ownerId = Number(ownerRes.lastInsertRowid);

    // 3. Seed 8 Products (with Company/Brand & Unique SKU)
    const productSeed = [
      {
        name: 'ORYIZON Organic Moringa Powder 250g',
        company: 'ORYIZON',
        sku: 'ORY-001',
        photo: '/seed-products/moringa.svg',
        cost: 32000,
        sell: 48000,
        stock: 24,
        limit: 5,
        unit: 'packet',
      },
      {
        name: 'Himalayan Ashwagandha Churna 200g',
        company: 'Himalaya',
        sku: 'HIM-001',
        photo: '/seed-products/ashwagandha.svg',
        cost: 21000,
        sell: 32000,
        stock: 18,
        limit: 5,
        unit: 'packet',
      },
      {
        name: 'Chyawanprash Special 500g',
        company: 'Dabur',
        sku: 'DAB-001',
        photo: '/seed-products/chyawanprash.svg',
        cost: 28000,
        sell: 39000,
        stock: 3, // Low stock!
        limit: 5,
        unit: 'piece',
      },
      {
        name: 'Organic Triphala Churna 100g',
        company: 'Dabur',
        sku: 'DAB-002',
        photo: '/seed-products/triphala.svg',
        cost: 9500,
        sell: 15000,
        stock: 15,
        limit: 5,
        unit: 'packet',
      },
      {
        name: 'Pure Mustard Oil 1L',
        company: 'Local',
        sku: 'LOC-001',
        photo: '/seed-products/mustard-oil.svg',
        cost: 24500,
        sell: 29500,
        stock: 4, // Low stock!
        limit: 6,
        unit: 'litre',
      },
      {
        name: 'Jeera Masino Rice 5kg',
        company: 'Local',
        sku: 'LOC-002',
        photo: '/seed-products/rice.svg',
        cost: 49000,
        sell: 58000,
        stock: 12,
        limit: 4,
        unit: 'packet',
      },
      {
        name: 'Tulsi Green Tea 25 Bags',
        company: 'Himalaya',
        sku: 'HIM-002',
        photo: '/seed-products/tulsi-tea.svg',
        cost: 12000,
        sell: 18500,
        stock: 20,
        limit: 5,
        unit: 'packet',
      },
      {
        name: 'Pure Amla Juice 1L',
        company: 'Emami',
        sku: 'EMA-001',
        photo: '/seed-products/amla-juice.svg',
        cost: 23000,
        sell: 34000,
        stock: 9,
        limit: 4,
        unit: 'litre',
      },
    ];

    const productIds: number[] = [];
    const insertProduct = db.prepare(
      `INSERT INTO products (shop_id, name, company, sku, photo, cost_price_paisa, sell_price_paisa, stock, low_stock_limit, unit, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    );
    const insertPurchase = db.prepare(
      `INSERT INTO purchases (shop_id, product_id, supplier_name, qty, cost_price_paisa, total_cost_paisa, created_by, purchased_at, npt_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    // Track seeded sales per product index so Opening Stock purchases match ledger math cleanly
    const seededSoldByIdx = [4, 1, 1, 2, 2, 3, 2, 1];
    productSeed.forEach((p, idx) => {
      const res = insertProduct.run(
        shopId,
        p.name,
        p.company,
        p.sku,
        p.photo,
        p.cost,
        p.sell,
        p.stock,
        p.limit,
        p.unit,
        nowIso,
        nowIso
      );
      const pid = Number(res.lastInsertRowid);
      productIds.push(pid);
      const openingPurchaseQty = Number((p.stock + (seededSoldByIdx[idx] ?? 0)).toFixed(3));
      insertPurchase.run(
        shopId,
        pid,
        'ORYIZON Wholesale Birgunj',
        openingPurchaseQty,
        p.cost,
        Math.round(openingPurchaseQty * p.cost),
        ownerId,
        nowIso,
        yesterdayNpt
      );
    });

    // 4. Sample Customers
    const insertCustomer = db.prepare(
      `INSERT INTO customers (shop_id, name, mobile, is_active, created_at) VALUES (?, ?, ?, 1, ?)`
    );
    const c1 = Number(insertCustomer.run(shopId, 'Ramesh Yadav', '9845112233', nowIso).lastInsertRowid);
    const c2 = Number(insertCustomer.run(shopId, 'Sita Devi Sah', '9811223344', nowIso).lastInsertRowid);
    const c3 = Number(insertCustomer.run(shopId, 'Binod Thakur', '9809876543', nowIso).lastInsertRowid);

    // Helper to insert seed bills cleanly
    const insertBill = db.prepare(
      `INSERT INTO bills (shop_id, bill_no, npt_date, customer_id, customer_name, customer_mobile, payment_type, total_paisa, profit_paisa, created_by, created_at, is_cancelled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    );
    const insertItem = db.prepare(
      `INSERT INTO bill_items (shop_id, bill_id, product_id, product_name, unit, qty, rate_paisa, cost_rate_paisa, amount_paisa, profit_paisa)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertUdhaar = db.prepare(
      `INSERT INTO udhaar_entries (shop_id, customer_id, bill_id, type, amount_paisa, payment_type, note, created_by, npt_date, created_at, is_cancelled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    );

    const createSeedBill = (opts: {
      nptDate: string;
      seq: number;
      createdAt: string;
      paymentType: 'Cash' | 'eSewa' | 'Khalti' | 'Udhaar';
      customerId?: number;
      customerName?: string;
      customerMobile?: string;
      lines: Array<{ idx: number; qty: number }>;
    }) => {
      let totalPaisa = 0;
      let profitPaisa = 0;
      const computed = opts.lines.map((l) => {
        const prod = productSeed[l.idx];
        const amount = computeLineAmountPaisa(l.qty, prod.sell);
        const profit = computeLineProfitPaisa(l.qty, prod.sell, prod.cost);
        totalPaisa += amount;
        profitPaisa += profit;
        return { pid: productIds[l.idx], prod, qty: l.qty, amount, profit };
      });

      const billNo = formatBillNo(opts.nptDate, opts.seq);
      const bRes = insertBill.run(
        shopId,
        billNo,
        opts.nptDate,
        opts.customerId ?? null,
        opts.customerName ?? '',
        opts.customerMobile ?? '',
        opts.paymentType,
        totalPaisa,
        profitPaisa,
        ownerId,
        opts.createdAt
      );
      const billId = Number(bRes.lastInsertRowid);

      for (const c of computed) {
        insertItem.run(
          shopId,
          billId,
          c.pid,
          c.prod.name,
          c.prod.unit,
          c.qty,
          c.prod.sell,
          c.prod.cost,
          c.amount,
          c.profit
        );
      }

      if (opts.paymentType === 'Udhaar' && opts.customerId) {
        insertUdhaar.run(
          shopId,
          opts.customerId,
          billId,
          'liya',
          totalPaisa,
          'Udhaar',
          `Bill ${billNo}`,
          ownerId,
          opts.nptDate,
          opts.createdAt
        );
      }
      return { billId, totalPaisa };
    };

    // Yesterday's bills (2 bills)
    const yestIso1 = new Date(now.getTime() - 26 * 3600 * 1000).toISOString();
    const yestIso2 = new Date(now.getTime() - 22 * 3600 * 1000).toISOString();

    createSeedBill({
      nptDate: yesterdayNpt,
      seq: 1,
      createdAt: yestIso1,
      paymentType: 'Udhaar',
      customerId: c1,
      customerName: 'Ramesh Yadav',
      customerMobile: '9845112233',
      lines: [
        { idx: 0, qty: 2 },
        { idx: 5, qty: 1 },
      ],
    });

    // Ramesh paid Rs. 500 jama yesterday
    insertUdhaar.run(
      shopId,
      c1,
      null,
      'jama',
      50000,
      'Cash',
      'Partial jama',
      ownerId,
      yesterdayNpt,
      yestIso2
    );

    createSeedBill({
      nptDate: yesterdayNpt,
      seq: 2,
      createdAt: yestIso2,
      paymentType: 'eSewa',
      customerId: c3,
      customerName: 'Binod Thakur',
      customerMobile: '9809876543',
      lines: [
        { idx: 1, qty: 1 },
        { idx: 6, qty: 2 },
      ],
    });

    // Today's bills (4 bills: Cash, eSewa, Khalti, Udhaar)
    const today1 = new Date(now.getTime() - 3 * 3600 * 1000).toISOString();
    const today2 = new Date(now.getTime() - 2 * 3600 * 1000).toISOString();
    const today3 = new Date(now.getTime() - 1 * 3600 * 1000).toISOString();
    const today4 = new Date(now.getTime() - 20 * 60 * 1000).toISOString();

    createSeedBill({
      nptDate: todayNpt,
      seq: 1,
      createdAt: today1,
      paymentType: 'Cash',
      lines: [
        { idx: 0, qty: 1 },
        { idx: 3, qty: 2 },
      ],
    });

    createSeedBill({
      nptDate: todayNpt,
      seq: 2,
      createdAt: today2,
      paymentType: 'eSewa',
      customerName: 'Binod Thakur',
      customerMobile: '9809876543',
      customerId: c3,
      lines: [
        { idx: 4, qty: 2 },
        { idx: 7, qty: 1 },
      ],
    });

    createSeedBill({
      nptDate: todayNpt,
      seq: 3,
      createdAt: today3,
      paymentType: 'Khalti',
      lines: [{ idx: 5, qty: 2 }],
    });

    createSeedBill({
      nptDate: todayNpt,
      seq: 4,
      createdAt: today4,
      paymentType: 'Udhaar',
      customerId: c2,
      customerName: 'Sita Devi Sah',
      customerMobile: '9811223344',
      lines: [
        { idx: 0, qty: 1 },
        { idx: 2, qty: 1 },
      ],
    });
  });

  runSeed();
  return { seeded: true };
}

// Run when invoked directly via `tsx db/seed.ts`
const isMain = process.argv[1]?.endsWith('seed.ts');
if (isMain) {
  import('dotenv/config').then(async () => {
    const { getDb, closeDb } = await import('./connection');
    const db = getDb();
    const result = seedDatabase(db);
    console.log(result.seeded ? 'Demo shop data seeded.' : 'Database already contains shops; skipped seed.');
    closeDb();
  });
}

import type Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { isShopPlanExpired, isValidNepaliMobile, normalizeNepaliMobile } from '../../src/lib/businessRules';
import { getNptDateString } from '../../src/lib/timezone';
import {
  clearSessionCookie,
  createAuthMiddleware,
  createSession,
  deleteSession,
  getSupportPhone,
  parseCookies,
  resolveAuthFromRequest,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyFirebaseAdminIdToken,
  type VerifiedGoogleAdmin,
} from '../auth';

export const GOOGLE_AUTH_ONLY_HASH = '!GOOGLE_AUTH_ONLY!';

export function createAuthRouter(
  getDb: () => Database.Database,
  options?: {
    verifyGoogleAdminToken?: (idToken: string) => Promise<VerifiedGoogleAdmin | null>;
  }
): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(getDb);
  const verifyGoogleAdmin = options?.verifyGoogleAdminToken ?? verifyFirebaseAdminIdToken;

  router.get('/session', (req, res) => {
    const db = getDb();
    const adminRow = db
      .prepare("SELECT id, password_hash FROM users WHERE role = 'admin' LIMIT 1")
      .get() as { id: number; password_hash: string } | undefined;
    const adminExists = Boolean(adminRow);
    const adminHasPassword = Boolean(
      process.env.SUPER_ADMIN_PASSWORD?.trim() ||
        (adminRow?.password_hash && adminRow.password_hash.startsWith('$2'))
    );
    const ctx = resolveAuthFromRequest(db, req);

    if (!ctx) {
      res.json({
        authenticated: false,
        user: null,
        shop: null,
        adminClaimed: adminExists,
        adminHasPassword,
        supportPhone: getSupportPhone(),
      });
      return;
    }

    // Check if shop became deactivated or expired after session creation
    if (ctx.user.role !== 'admin' && ctx.shop) {
      const supportPhone = getSupportPhone();
      if (!ctx.shop.isActive || isShopPlanExpired(ctx.shop.planExpiry, getNptDateString())) {
        res.json({
          authenticated: false,
          user: null,
          shop: null,
          adminClaimed: adminExists,
          adminHasPassword,
          supportPhone,
          blockedReason: !ctx.shop.isActive
            ? `Your shop subscription is currently paused. Please contact ${supportPhone} to reactivate.`
            : `Your ${ctx.shop.plan} plan expired on ${ctx.shop.planExpiry}. Please contact ${supportPhone} to renew.`,
        });
        return;
      }
    }

    res.json({
      authenticated: true,
      user: ctx.user,
      shop: ctx.shop,
      adminClaimed: adminExists,
      adminHasPassword,
      supportPhone: getSupportPhone(),
    });
  });

  router.post('/login', (req, res) => {
    const db = getDb();
    const rawMobile = typeof req.body?.mobile === 'string' ? req.body.mobile : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const loginMode =
      req.body?.loginMode === 'admin' || req.body?.loginMode === 'shop' ? req.body.loginMode : null;
    const mobile = normalizeNepaliMobile(rawMobile);

    if (!mobile || !password) {
      res.status(400).json({ error: 'Please enter mobile number and password.' });
      return;
    }

    const user = db
      .prepare(
        `SELECT id, shop_id, name, mobile, password_hash, role, is_active
         FROM users WHERE mobile = ?`
      )
      .get(mobile) as
      | {
          id: number;
          shop_id: number | null;
          name: string;
          mobile: string;
          password_hash: string;
          role: 'admin' | 'owner' | 'staff';
          is_active: number;
        }
      | undefined;

    if (!user || !user.password_hash.startsWith('$2') || !bcrypt.compareSync(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid mobile number or password.' });
      return;
    }

    if (user.is_active !== 1) {
      res.status(403).json({
        error: `This user account is deactivated. Contact ${getSupportPhone()}.`,
      });
      return;
    }

    if (loginMode === 'admin' && user.role !== 'admin') {
      res.status(403).json({
        error: 'This mobile number belongs to a shop account. Please switch to Shop Login.',
      });
      return;
    }

    if (loginMode === 'shop' && user.role === 'admin') {
      res.status(403).json({
        error: 'This is a Super Admin account. Please switch to the Super Admin tab.',
      });
      return;
    }

    let shopObj = null;
    if (user.role !== 'admin') {
      if (!user.shop_id) {
        res.status(403).json({ error: 'Shop not linked to this account.' });
        return;
      }
      const shop = db
        .prepare(
          `SELECT id, name, address, phone, pan, logo, plan, plan_expiry, is_active, language
           FROM shops WHERE id = ?`
        )
        .get(user.shop_id) as
        | {
            id: number;
            name: string;
            address: string;
            phone: string;
            pan: string;
            logo: string | null;
            plan: 'Demo' | 'Basic' | 'Standard';
            plan_expiry: string;
            is_active: number;
            language: 'ne' | 'en';
          }
        | undefined;

      const supportPhone = getSupportPhone();
      if (!shop || shop.is_active !== 1) {
        res.status(403).json({
          code: 'SHOP_INACTIVE',
          supportPhone,
          error: `Your shop account is deactivated. Please contact ${supportPhone} to reactivate your subscription.`,
        });
        return;
      }

      if (isShopPlanExpired(shop.plan_expiry, getNptDateString())) {
        res.status(403).json({
          code: 'PLAN_EXPIRED',
          supportPhone,
          error: `Your ${shop.plan} plan expired on ${shop.plan_expiry}. Please contact ${supportPhone} to renew.`,
        });
        return;
      }

      shopObj = {
        id: shop.id,
        name: shop.name,
        address: shop.address,
        phone: shop.phone,
        pan: shop.pan,
        logo: shop.logo,
        plan: shop.plan,
        planExpiry: shop.plan_expiry,
        isActive: shop.is_active === 1,
        language: shop.language,
      };
    }

    const token = createSession(db, user.id);
    setSessionCookie(req, res, token);

    res.json({
      user: {
        id: user.id,
        shopId: user.shop_id,
        name: user.name,
        mobile: user.mobile,
        role: user.role,
      },
      shop: shopObj,
    });
  });

  // First-run Super Admin setup/claim route when no admin exists and SUPER_ADMIN_PASSWORD env is unset
  router.post('/admin/claim', (req, res) => {
    const db = getDb();
    if (process.env.SUPER_ADMIN_PASSWORD?.trim()) {
      res.status(409).json({ error: 'Super Admin is managed via server environment configuration.' });
      return;
    }

    const rawMobile = typeof req.body?.mobile === 'string' ? req.body.mobile : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const name =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : 'Raaz (Super Admin)';
    const mobile = normalizeNepaliMobile(rawMobile);

    if (!isValidNepaliMobile(mobile)) {
      res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const claimTx = db.transaction(() => {
      const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
      if (existingAdmin) {
        return { conflict: 'Super Admin account has already been claimed.' } as const;
      }
      const mobileTaken = db.prepare('SELECT id FROM users WHERE mobile = ?').get(mobile);
      if (mobileTaken) {
        return { conflict: 'This mobile number is already registered.' } as const;
      }

      const hash = bcrypt.hashSync(password, 10);
      const info = db
        .prepare(
          "INSERT INTO users (shop_id, name, mobile, password_hash, role, is_active, created_at) VALUES (NULL, ?, ?, ?, 'admin', 1, ?)"
        )
        .run(name, mobile, hash, new Date().toISOString());

      return { userId: Number(info.lastInsertRowid) } as const;
    });

    const outcome = claimTx();
    if ('conflict' in outcome) {
      res.status(409).json({ error: outcome.conflict });
      return;
    }

    const token = createSession(db, outcome.userId);
    setSessionCookie(req, res, token);

    res.status(201).json({
      user: {
        id: outcome.userId,
        shopId: null,
        name,
        mobile,
        role: 'admin',
      },
      shop: null,
    });
  });

  // Google Auth verified Super Admin login (cryptographically checks Firebase ID token + allowed admin email)
  router.post('/admin/google', async (req, res) => {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken : '';
    if (!idToken) {
      res.status(400).json({ error: 'Google sign-in token is required.' });
      return;
    }

    let verified: VerifiedGoogleAdmin | null = null;
    try {
      verified = await verifyGoogleAdmin(idToken);
    } catch {
      res.status(502).json({ error: 'Could not verify Google account right now. Please try again.' });
      return;
    }

    if (!verified) {
      res.status(403).json({
        error: 'Only the authorized Super Admin Google account can access the Admin Panel.',
      });
      return;
    }

    const db = getDb();
    const resolveAdminTx = db.transaction(() => {
      const existing = db
        .prepare("SELECT id, name, mobile, is_active FROM users WHERE role = 'admin' LIMIT 1")
        .get() as { id: number; name: string; mobile: string; is_active: number } | undefined;

      if (existing) {
        if (existing.is_active !== 1) {
          return { error: 'Super Admin account is deactivated.' } as const;
        }
        return { id: existing.id, name: existing.name, mobile: existing.mobile } as const;
      }

      // First-time Google bootstrap: pick an unused 10-digit mobile slot cleanly
      const envCandidate = normalizeNepaliMobile(process.env.SUPER_ADMIN_MOBILE || '9811110703');
      const candidates = [
        isValidNepaliMobile(envCandidate) ? envCandidate : '9811110703',
        '9811110703',
        '9800000000',
        '9899999999',
        '9899999998',
      ];
      let chosenMobile = '';
      for (const cand of candidates) {
        const taken = db.prepare('SELECT id FROM users WHERE mobile = ?').get(cand);
        if (!taken) {
          chosenMobile = cand;
          break;
        }
      }
      if (!chosenMobile) {
        return { error: 'Could not allocate Super Admin mobile slot.' } as const;
      }

      const info = db
        .prepare(
          "INSERT INTO users (shop_id, name, mobile, password_hash, role, is_active, created_at) VALUES (NULL, ?, ?, ?, 'admin', 1, ?)"
        )
        .run(verified.name, chosenMobile, GOOGLE_AUTH_ONLY_HASH, new Date().toISOString());

      return { id: Number(info.lastInsertRowid), name: verified.name, mobile: chosenMobile } as const;
    });

    const outcome = resolveAdminTx();
    if ('error' in outcome) {
      res.status(403).json({ error: outcome.error });
      return;
    }

    const token = createSession(db, outcome.id);
    setSessionCookie(req, res, token);

    res.json({
      user: {
        id: outcome.id,
        shopId: null,
        name: outcome.name,
        mobile: outcome.mobile,
        role: 'admin',
      },
      shop: null,
    });
  });

  router.post('/logout', (req, res) => {
    const db = getDb();
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[SESSION_COOKIE_NAME];
    if (rawToken) {
      deleteSession(db, rawToken);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  router.post('/change-password', requireAuth, (req, res) => {
    const db = getDb();
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const userRow = db
      .prepare('SELECT id, password_hash FROM users WHERE id = ?')
      .get(req.auth!.user.id) as { id: number; password_hash: string } | undefined;

    if (!userRow || !userRow.password_hash.startsWith('$2') || !bcrypt.compareSync(currentPassword, userRow.password_hash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }

    const newHash = bcrypt.hashSync(newPassword, 10);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, userRow.id);
    res.json({ ok: true });
  });

  return router;
}

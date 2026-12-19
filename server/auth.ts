import crypto from 'crypto';
import type Database from 'better-sqlite3';
import type { NextFunction, Request, Response } from 'express';
import { isShopPlanExpired, type Language, type ShopPlan, type UserRole } from '../src/lib/businessRules';
import { getNptDateString } from '../src/lib/timezone';
import firebaseConfig from '../firebase-applet-config.json';

export const SESSION_COOKIE_NAME = 'ds_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days persistent shop session

export interface AuthUser {
  id: number;
  shopId: number | null;
  name: string;
  mobile: string;
  role: UserRole;
}

export interface AuthShop {
  id: number;
  name: string;
  address: string;
  phone: string;
  pan: string;
  logo: string | null;
  plan: ShopPlan;
  planExpiry: string;
  isActive: boolean;
  language: Language;
}

export interface AuthContext {
  sessionId: string;
  user: AuthUser;
  shop: AuthShop | null;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function getSupportPhone(): string {
  return (process.env.SUPPORT_PHONE || '+977-9800000000').trim();
}

export function getAllowedAdminEmail(): string {
  return (process.env.SUPER_ADMIN_EMAIL || '20781a05g8raj@gmail.com').trim().toLowerCase();
}

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let cachedCerts: { certs: Record<string, string>; expiresAtMs: number } | null = null;

async function fetchFirebaseCerts(forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh && cachedCerts && Date.now() < cachedCerts.expiresAtMs) {
    return cachedCerts.certs;
  }
  const resp = await fetch(FIREBASE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Could not verify Google authentication certificates.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 300;
  cachedCerts = { certs, expiresAtMs: Date.now() + maxAgeSec * 1000 };
  return certs;
}

function decodeBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  return Buffer.from(pad === 0 ? normalized : normalized + '='.repeat(4 - pad), 'base64');
}

export interface VerifiedGoogleAdmin {
  uid: string;
  email: string;
  name: string;
}

export async function verifyFirebaseAdminIdToken(idToken: string): Promise<VerifiedGoogleAdmin | null> {
  if (typeof idToken !== 'string') return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  let header: { alg?: string; kid?: string };
  let payload: {
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };
  try {
    header = JSON.parse(decodeBase64Url(parts[0]).toString('utf8'));
    payload = JSON.parse(decodeBase64Url(parts[1]).toString('utf8'));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  let certs = await fetchFirebaseCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await fetchFirebaseCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  const sigBuf = decodeBase64Url(parts[2]);
  if (!verifier.verify(certPem, sigBuf)) {
    return null;
  }

  const projectId = (process.env.FIREBASE_PROJECT_ID || firebaseConfig.projectId || '').trim();
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    !projectId ||
    payload.iss !== `https://securetoken.google.com/${projectId}` ||
    payload.aud !== projectId ||
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300
  ) {
    return null;
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!payload.email_verified || !email || email !== getAllowedAdminEmail()) {
    return null;
  }

  return {
    uid: payload.sub,
    email,
    name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : 'Raaz (Super Admin)',
  };
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  return Boolean(req.secure);
}

export function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'Max-Age=0', 'HttpOnly'];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function createSession(db: Database.Database, userId: number): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const hashedId = hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.prepare('INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    hashedId,
    userId,
    expiresAt,
    now.toISOString()
  );

  return rawToken;
}

export function deleteSession(db: Database.Database, rawToken: string): void {
  const hashedId = hashSessionToken(rawToken);
  db.prepare('DELETE FROM sessions WHERE id = ?').run(hashedId);
}

export function resolveAuthFromRequest(db: Database.Database, req: Request): AuthContext | null {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const hashedId = hashSessionToken(rawToken);
  const row = db
    .prepare(
      `SELECT
        s.id AS session_id,
        s.expires_at,
        u.id AS user_id,
        u.shop_id,
        u.name AS user_name,
        u.mobile AS user_mobile,
        u.role,
        u.is_active AS user_active,
        sh.id AS s_id,
        sh.name AS s_name,
        sh.address AS s_address,
        sh.phone AS s_phone,
        sh.pan AS s_pan,
        sh.logo AS s_logo,
        sh.plan AS s_plan,
        sh.plan_expiry AS s_plan_expiry,
        sh.is_active AS s_is_active,
        sh.language AS s_language
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN shops sh ON sh.id = u.shop_id
      WHERE s.id = ?`
    )
    .get(hashedId) as
    | {
        session_id: string;
        expires_at: string;
        user_id: number;
        shop_id: number | null;
        user_name: string;
        user_mobile: string;
        role: UserRole;
        user_active: number;
        s_id: number | null;
        s_name: string | null;
        s_address: string | null;
        s_phone: string | null;
        s_pan: string | null;
        s_logo: string | null;
        s_plan: ShopPlan | null;
        s_plan_expiry: string | null;
        s_is_active: number | null;
        s_language: Language | null;
      }
    | undefined;

  if (!row) return null;

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(hashedId);
    return null;
  }

  if (row.user_active !== 1) {
    return null;
  }

  const shop: AuthShop | null =
    row.s_id !== null
      ? {
          id: row.s_id,
          name: row.s_name ?? '',
          address: row.s_address ?? '',
          phone: row.s_phone ?? '',
          pan: row.s_pan ?? '',
          logo: row.s_logo ?? null,
          plan: (row.s_plan ?? 'Demo') as ShopPlan,
          planExpiry: row.s_plan_expiry ?? '',
          isActive: row.s_is_active === 1,
          language: (row.s_language ?? 'ne') as Language,
        }
      : null;

  return {
    sessionId: hashedId,
    user: {
      id: row.user_id,
      shopId: row.shop_id,
      name: row.user_name,
      mobile: row.user_mobile,
      role: row.role,
    },
    shop,
  };
}

export function verifyCsrfProtection(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  // Require either custom X-Requested-With header or matching Origin
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'DukaanSathi' || requestedWith === 'XMLHttpRequest') {
    next();
    return;
  }

  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host.split(',')[0].trim()) {
        next();
        return;
      }
    } catch {
      // fall through
    }
  }

  res.status(403).json({ error: 'Cross-site request blocked.' });
}

export function createAuthMiddleware(getDb: () => Database.Database) {
  const requireAuth = (req: Request, res: Response, next: NextFunction): void => {
    const db = getDb();
    const ctx = resolveAuthFromRequest(db, req);
    if (!ctx) {
      res.status(401).json({ error: 'Authentication required. Please log in.' });
      return;
    }

    if (ctx.user.role !== 'admin') {
      if (!ctx.shop) {
        res.status(403).json({ error: 'No shop assigned to this account.' });
        return;
      }
      const supportPhone = getSupportPhone();
      if (!ctx.shop.isActive) {
        res.status(403).json({
          code: 'SHOP_INACTIVE',
          supportPhone,
          error: `Your shop subscription is currently paused. Please contact ${supportPhone} to reactivate.`,
        });
        return;
      }
      if (isShopPlanExpired(ctx.shop.planExpiry, getNptDateString())) {
        res.status(403).json({
          code: 'PLAN_EXPIRED',
          supportPhone,
          error: `Your ${ctx.shop.plan} plan expired on ${ctx.shop.planExpiry}. Please contact ${supportPhone} to renew.`,
        });
        return;
      }
    }

    req.auth = ctx;
    next();
  };

  const requireRole = (...roles: UserRole[]) => {
    return (req: Request, res: Response, next: NextFunction): void => {
      if (!req.auth || !roles.includes(req.auth.user.role)) {
        res.status(403).json({ error: 'You do not have permission for this action.' });
        return;
      }
      next();
    };
  };

  const requireShopContext = (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth || req.auth.user.role === 'admin' || !req.auth.user.shopId || !req.auth.shop) {
      res.status(403).json({ error: 'Shop account required for this operation.' });
      return;
    }
    next();
  };

  return { requireAuth, requireRole, requireShopContext };
}

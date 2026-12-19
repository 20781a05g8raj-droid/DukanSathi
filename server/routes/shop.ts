import type Database from 'better-sqlite3';
import { Router } from 'express';
import type { Language } from '../../src/lib/businessRules';
import { createAuthMiddleware } from '../auth';

const MAX_LOGO_DATA_URL_LENGTH = 320_000; // ~230KB image data URL cap

export function isAllowedImageValue(val: string | null | undefined): boolean {
  if (!val) return true;
  if (val.startsWith('/seed-products/')) return true;
  if (val.length > MAX_LOGO_DATA_URL_LENGTH) return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val);
}

export function createShopRouter(getDb: () => Database.Database): Router {
  const router = Router();
  const { requireAuth, requireRole, requireShopContext } = createAuthMiddleware(getDb);

  router.use(requireAuth, requireShopContext);

  router.get('/', (req, res) => {
    res.json({ shop: req.auth!.shop });
  });

  router.patch('/', requireRole('owner'), (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const current = req.auth!.shop!;

    const name =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : current.name;
    const address =
      typeof req.body?.address === 'string' ? req.body.address.trim() : current.address;
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : current.phone;
    const pan = typeof req.body?.pan === 'string' ? req.body.pan.trim() : current.pan;
    const language: Language =
      req.body?.language === 'en' || req.body?.language === 'ne'
        ? req.body.language
        : current.language;

    let logo = current.logo;
    if (req.body?.logo === null) {
      logo = null;
    } else if (typeof req.body?.logo === 'string') {
      if (!isAllowedImageValue(req.body.logo)) {
        res.status(400).json({ error: 'Logo must be a compressed PNG/JPEG/WebP image under 220 KB.' });
        return;
      }
      logo = req.body.logo;
    }

    const updatedAt = new Date().toISOString();
    db.prepare(
      `UPDATE shops SET name = ?, address = ?, phone = ?, pan = ?, logo = ?, language = ?, updated_at = ?
       WHERE id = ?`
    ).run(name, address, phone, pan, logo, language, updatedAt, shopId);

    res.json({
      shop: {
        ...current,
        name,
        address,
        phone,
        pan,
        logo,
        language,
      },
    });
  });

  router.patch('/language', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const language = req.body?.language;
    if (language !== 'ne' && language !== 'en') {
      res.status(400).json({ error: 'Invalid language.' });
      return;
    }
    db.prepare('UPDATE shops SET language = ?, updated_at = ? WHERE id = ?').run(
      language,
      new Date().toISOString(),
      shopId
    );
    res.json({ ok: true, language });
  });

  return router;
}

import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Cloudflare's official public always-pass test sitekey for unconfigured dev/preview
const TURNSTILE_TEST_SITE_KEY = '1x00000000000000000000AA';
const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 30;
const verifyAttempts = new Map<string, { count: number; resetAt: number }>();

const DATA_DIR = path.resolve(__dirname, 'data');
const SITE_CONFIG_FILE = path.join(DATA_DIR, 'site-config.json');
const ADMIN_EMAILS = new Set(['iqbal.kerja@gmail.com', 'sahrul.habibi645@gmail.com']);
const IDENTITY_TOOLKIT_URL = 'https://identitytoolkit.googleapis.com/v1/accounts:lookup';

function getFirebaseWebApiKey(): string {
  const envKey = (process.env.FIREBASE_WEB_API_KEY || '').trim();
  if (envKey) return envKey;
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
    return (cfg.apiKey || '').trim();
  } catch {
    return '';
  }
}

interface VerifiedAdmin {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyAdminToken(idToken: string): Promise<VerifiedAdmin | null> {
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey || !idToken) return null;
  try {
    const res = await fetch(`${IDENTITY_TOOLKIT_URL}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // The Web API key has HTTP referrer restrictions; server-to-server calls
        // need an allowed Referer or Identity Toolkit returns 403 ACCESS_DENIED.
        Referer: (process.env.APP_URL || 'https://aunkgarage.id/').trim(),
      },
      body: JSON.stringify({ idToken }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user.email || user.emailVerified !== true) return null;
    if (!ADMIN_EMAILS.has(user.email.toLowerCase())) return null;
    return { uid: user.localId, email: user.email, emailVerified: true };
  } catch {
    return null;
  }
}

function getTurnstileEnv() {
  const siteKey = (process.env.TURNSTILE_SITE_KEY || process.env.VITE_TURNSTILE_SITE_KEY || '').trim();
  const secretKey = (process.env.TURNSTILE_SECRET_KEY || '').trim();
  return { siteKey, secretKey };
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket.remoteAddress || '').slice(0, 64);
}

function isRateLimited(ip: string): boolean {
  if (!ip) return false;
  const now = Date.now();
  if (verifyAttempts.size > 1000) {
    for (const [key, entry] of verifyAttempts) {
      if (entry.resetAt <= now) verifyAttempts.delete(key);
    }
  }
  const current = verifyAttempts.get(ip);
  if (!current || current.resetAt <= now) {
    verifyAttempts.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  if (current.count >= RATE_MAX_REQUESTS) {
    return true;
  }
  current.count += 1;
  return false;
}

function isSameOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin || typeof origin !== 'string') return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const rawForwardedHost = req.headers['x-forwarded-host'];
    const allowedHosts = new Set<string>();
    if (typeof rawForwardedHost === 'string') {
      rawForwardedHost.split(',').forEach((h) => allowedHosts.add(h.trim().toLowerCase()));
    }
    const hostHeader = req.headers.host;
    if (typeof hostHeader === 'string') {
      allowedHosts.add(hostHeader.trim().toLowerCase());
    }
    return allowedHosts.size === 0 || allowedHosts.has(originHost);
  } catch {
    return false;
  }
}

interface CloudflareVerifyResponse {
  success?: boolean;
  'error-codes'?: string[];
  action?: string;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  // Keep Turnstile endpoints tightly bounded, while allowing compressed image
  // data URLs in /api/site-config.
  app.use((req, res, next) => {
    if (req.path === '/api/site-config') return next();
    return express.json({ limit: '16kb' })(req, res, next);
  });

  app.get('/api/turnstile/config', (_req: Request, res: Response) => {
    const { siteKey, secretKey } = getTurnstileEnv();
    if (siteKey && secretKey) {
      res.json({ siteKey, mode: 'live', configured: true });
      return;
    }
    if (siteKey || secretKey) {
      res.json({ siteKey, mode: 'misconfigured', configured: false });
      return;
    }
    res.json({ siteKey: TURNSTILE_TEST_SITE_KEY, mode: 'test', configured: false });
  });

  app.post('/api/turnstile/verify', async (req: Request, res: Response) => {
    if (!isSameOrigin(req)) {
      res.status(403).json({ verified: false, error: 'Asal permintaan tidak diizinkan.' });
      return;
    }

    const clientIp = getClientIp(req);
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        verified: false,
        error: 'Terlalu banyak percobaan verifikasi. Mohon tunggu sebentar lalu coba lagi.',
      });
      return;
    }

    const body = req.body as { token?: unknown } | undefined;
    const rawToken = typeof body?.token === 'string' ? body.token.trim() : '';
    if (!rawToken || rawToken.length > 2048) {
      res.status(400).json({
        verified: false,
        error: 'Token verifikasi Turnstile tidak ditemukan. Silakan selesaikan verifikasi keamanan terlebih dahulu.',
      });
      return;
    }

    const { siteKey, secretKey } = getTurnstileEnv();

    if ((siteKey && !secretKey) || (!siteKey && secretKey)) {
      res.status(503).json({
        verified: false,
        error: 'Konfigurasi Turnstile belum lengkap di server. Pastikan TURNSTILE_SITE_KEY dan TURNSTILE_SECRET_KEY keduanya sudah diatur.',
      });
      return;
    }

    if (!secretKey) {
      // Unconfigured preview/dev test mode with Cloudflare's official test sitekey
      if (rawToken.length < 10) {
        res.status(400).json({
          verified: false,
          error: 'Verifikasi keamanan belum selesai. Silakan ulangi centang Turnstile.',
        });
        return;
      }
      res.json({ verified: true, mode: 'test' });
      return;
    }

    try {
      const formData = new URLSearchParams();
      formData.set('secret', secretKey);
      formData.set('response', rawToken);
      if (clientIp) {
        formData.set('remoteip', clientIp);
      }

      const verifyRes = await fetch(TURNSTILE_VERIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formData.toString(),
        signal: AbortSignal.timeout(8000),
      });

      if (!verifyRes.ok) {
        res.status(502).json({
          verified: false,
          error: 'Layanan verifikasi Turnstile sedang tidak dapat dihubungi. Coba lagi sebentar.',
        });
        return;
      }

      const data = (await verifyRes.json()) as CloudflareVerifyResponse;
      if (!data.success) {
        res.status(403).json({
          verified: false,
          error: 'Verifikasi keamanan Turnstile gagal atau kedaluwarsa. Silakan verifikasi ulang.',
        });
        return;
      }

      res.json({ verified: true, mode: 'live' });
    } catch {
      res.status(502).json({
        verified: false,
        error: 'Gagal terhubung ke server verifikasi keamanan. Silakan coba lagi.',
      });
    }
  });

  app.get('/api/site-config', (_req: Request, res: Response) => {
    try {
      if (!fs.existsSync(SITE_CONFIG_FILE)) {
        res.status(404).json({ error: 'Site config not saved yet.' });
        return;
      }
      const raw = fs.readFileSync(SITE_CONFIG_FILE, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      res.json(parsed);
    } catch {
      res.status(500).json({ error: 'Gagal membaca konfigurasi situs.' });
    }
  });

  app.post('/api/site-config', express.json({ limit: '10mb' }), async (req: Request, res: Response) => {
    if (!isSameOrigin(req)) {
      res.status(403).json({ error: 'Asal permintaan tidak diizinkan.' });
      return;
    }
    const authHeader = req.headers.authorization;
    const idToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    const admin = await verifyAdminToken(idToken);
    if (!admin) {
      res.status(403).json({ error: 'Akses ditolak: login dengan akun Google admin terverifikasi.' });
      return;
    }
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ error: 'Payload konfigurasi tidak valid.' });
      return;
    }
    if (
      typeof body.brandName !== 'string' ||
      typeof body.themePreset !== 'string' ||
      typeof body.layoutTemplate !== 'string' ||
      typeof body.cornerStyle !== 'string' ||
      typeof body.navLabels !== 'object' ||
      typeof body.copy !== 'object' ||
      typeof body.images !== 'object' ||
      !Array.isArray(body.shippingSteps) ||
      body.shippingSteps.length > 8 ||
      !Array.isArray(body.portfolioCases) ||
      body.portfolioCases.length > 12
    ) {
      res.status(400).json({ error: 'Field konfigurasi wajib tidak lengkap.' });
      return;
    }
    for (const c of body.portfolioCases) {
      if (
        typeof c !== 'object' ||
        c === null ||
        typeof c.id !== 'string' ||
        typeof c.title !== 'string' ||
        typeof c.image !== 'string' ||
        c.image.length > 650_000
      ) {
        res.status(400).json({ error: 'Data kartu portofolio tidak valid.' });
        return;
      }
    }
    const payload = {
      ...body,
      updatedBy: admin.uid,
      updatedAt: new Date().toISOString(),
    };
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${SITE_CONFIG_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmp, SITE_CONFIG_FILE);
      res.json({ ok: true, updatedAt: payload.updatedAt, updatedBy: admin.uid });
    } catch {
      res.status(500).json({ error: 'Gagal menyimpan konfigurasi situs ke server.' });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req: Request, res: Response) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'Not found' });
          return;
        }
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

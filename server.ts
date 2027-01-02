import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import compression from 'compression';
import { createServer as createViteServer } from 'vite';
import { authRouter } from './server/routes/auth';
import { customerRouter } from './server/routes/customer';
import { adminRouter } from './server/routes/admin';
import { ordersRouter } from './server/routes/orders';
import { schemaRouter } from './server/routes/schema';
import { paymentRouter, expireStalePendingPayments } from './server/routes/payment';
import { uploadRouter } from './server/routes/upload';
import { seoRouter } from './server/routes/seo';
import { realtimeRouter } from './server/routes/realtime';
import readyMadeRouter, { handleCouponValidation } from './server/routes/readyMade';
import { productLibrariesRouter } from './server/routes/productLibraries';
import { mapsRouter } from './server/routes/maps';
import { contactRouter } from './server/routes/contact';
import { alterationsRouter } from './server/routes/alterations';
import { db } from './server/db';
import { csrfProtectionMiddleware } from './server/auth';
import { loadEnvFileIfPresent } from './server/lib/mysqlStorage';
import {
  securityHeadersMiddleware,
  sanitizationMiddleware,
  loginRateLimiter,
  orderPlacementRateLimiter,
  registerRateLimiter,
  orderTrackRateLimiter,
  couponRateLimiter,
} from './server/lib/security';
import { getPublicShopSettings } from './server/lib/smsTemplates';
import { stripPublicFabricCosts } from './server/lib/costAccounting';
import { sendCachedJson, invalidateCatalogCache } from './server/lib/catalogCache';
import { clientErrorsRouter, adminClientErrorsRouter } from './server/routes/clientErrors';

loadEnvFileIfPresent();

async function startServer() {
  // Initialize Hostinger MySQL connection (or stay on local JSON when DB_* vars are unset)
  await db.init();

  const app = express();
  const envPort = process.env.PORT ? parseInt(process.env.PORT, 10) : NaN;
  const nginxPort = process.env.NGINX_PORT ? parseInt(process.env.NGINX_PORT, 10) : NaN;
  const defaultAppPort = process.env.DEFAULT_APP_PORT ? parseInt(process.env.DEFAULT_APP_PORT, 10) : 3000;
  const PORT =
    Number.isFinite(nginxPort) && envPort === nginxPort
      ? (Number.isFinite(defaultAppPort) ? defaultAppPort : 3000)
      : (Number.isFinite(envPort) ? envPort : 3000);

  // Enable trust proxy for Hostinger/LiteSpeed/Nginx reverse proxies
  app.set('trust proxy', 1);

  // Enforce HTTP -> HTTPS 301 redirect when behind a reverse proxy serving HTTP
  app.use((req, res, next) => {
    if (req.path === '/api/health') return next();
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (forwardedProto === 'http') {
      const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      if (/^[a-z0-9.-]+(?::\d{1,5})?$/i.test(rawHost)) {
        return res.redirect(301, `https://${rawHost}${req.originalUrl}`);
      }
    }
    return next();
  });

  // Prevent search engine indexing while unpublished/staging (until SITE_INDEXABLE=true)
  app.use((_req, res, next) => {
    if (String(process.env.SITE_INDEXABLE || '').trim().toLowerCase() !== 'true') {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    next();
  });

  // Optional staging password gate (active whenever STAGING_ACCESS_PASSWORD is set)
  app.use((req, res, next) => {
    const stagingPassword = String(process.env.STAGING_ACCESS_PASSWORD || '').trim();
    if (!stagingPassword) return next();
    if (req.path === '/api/health' || req.path === '/robots.txt') return next();

    const authHeader = String(req.headers.authorization || '');
    if (authHeader.startsWith('Basic ')) {
      try {
        const decoded = Buffer.from(authHeader.slice(6).trim(), 'base64').toString('utf8');
        const colonIdx = decoded.indexOf(':');
        const providedPass = colonIdx >= 0 ? decoded.slice(colonIdx + 1) : decoded;
        const expectedBuf = Buffer.from(stagingPassword, 'utf8');
        const providedBuf = Buffer.from(providedPass, 'utf8');
        if (expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf)) {
          return next();
        }
      } catch {
        // Fall through to 401
      }
    }
    res.setHeader('WWW-Authenticate', 'Basic realm="Digital Dorji Staging Preview"');
    return res.status(401).type('text/plain').send('Staging preview authentication required.');
  });

  // HTTP Compression (gzip/deflate) for API JSON, JS, CSS, and SVG — skip SSE streams
  app.use(compression({
    threshold: 1024,
    filter: (req, res) => {
      if (req.path === '/api/realtime/events' || req.headers.accept === 'text/event-stream') {
        return false;
      }
      return compression.filter(req, res);
    },
  }));

  // Security Headers
  app.use(securityHeadersMiddleware);

  // Body parsers with size limit (protects against DOS payload attacks)
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Input Sanitization (XSS and script injection defense)
  app.use(sanitizationMiddleware);

  // CSRF check for cookie-authenticated API mutations
  app.use('/api', csrfProtectionMiddleware);

  // Server-side API request timeout guard so slow handlers never hang into proxy 504s
  const API_TIMEOUT_MS = 15_000;
  app.use('/api', (req, res, next) => {
    if (
      req.path === '/realtime/events' ||
      req.path.startsWith('/upload') ||
      req.headers.accept === 'text/event-stream'
    ) {
      return next();
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (settled || res.headersSent || res.writableEnded) return;
      settled = true;
      res.status(504).json({
        success: false,
        code: 'GATEWAY_TIMEOUT',
        error: 'Taking longer than usual — please tap to retry.',
        errorBn: 'অনুরোধটি সম্পন্ন হতে বেশি সময় লাগছে — আবার চেষ্টা করুন।',
      });
    }, API_TIMEOUT_MS);

    const cleanup = () => {
      settled = true;
      clearTimeout(timer);
    };
    res.once('finish', cleanup);
    res.once('close', cleanup);
    next();
  });

  // Automatically invalidate catalog cache after successful catalog/settings mutations
  app.use('/api', (req, res, next) => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next();
    res.once('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        const p = req.path || '';
        if (
          p.startsWith('/admin/garments') ||
          p.startsWith('/admin/fabrics') ||
          p.startsWith('/admin/settings') ||
          p.startsWith('/admin/locations') ||
          p.startsWith('/admin/zones') ||
          p.startsWith('/catalog/libraries') ||
          p.startsWith('/ready-made/admin')
        ) {
          invalidateCatalogCache();
        }
      }
    });
    next();
  });

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    const storage = db.getStorageStatus();
    res.json({
      status: 'ok',
      service: 'Digital Dorji Bespoke Tailoring Atelier API',
      version: '2.0.0-production',
      storage: storage.mode,
      timestamp: new Date().toISOString()
    });
  });

  // Public Catalog Endpoints (Dynamic databases unified with Admin dashboard saves; excludes drafts/inactive)
  app.get('/api/catalog/garments', (req, res) => {
    sendCachedJson(req, res, 'catalog:garments', () => {
      const publicGarments = db
        .getGarmentsCatalog()
        .filter((g: any) => g && g.active !== false && g.status !== 'draft' && g.status !== 'archived');
      return { garments: publicGarments };
    });
  });

  app.get('/api/catalog/fabrics', (req, res) => {
    sendCachedJson(req, res, 'catalog:fabrics', () => {
      const publicFabrics = db
        .getFabricsCatalog()
        .filter((f: any) => f && f.active !== false && f.status !== 'draft' && f.status !== 'archived')
        .map((f: any) => stripPublicFabricCosts(f));
      return { fabrics: publicFabrics };
    });
  });

  app.get('/api/catalog/settings', (req, res) => {
    sendCachedJson(
      req,
      res,
      'catalog:settings',
      () => ({
        settings: getPublicShopSettings(db.getData().settings),
      }),
      { ttlMs: 30_000, cacheControl: 'no-cache' }
    );
  });

  app.use('/api/catalog/libraries', productLibrariesRouter);

  // SEO Static and Dynamic Routes (sitemap.xml and robots.txt)
  app.use('/', seoRouter);

  // Rate-Limited Sensitive API Routes
  app.use('/api/auth/login', loginRateLimiter);
  app.use('/api/auth/register', registerRateLimiter);
  app.use('/api/auth/admin-login', loginRateLimiter);
  app.use('/api/auth/staff-login', loginRateLimiter);
  app.use('/api/auth/password-reset', loginRateLimiter);
  app.use('/api/admin/login', loginRateLimiter);
  app.use('/api/auth', authRouter);

  app.post('/api/orders', orderPlacementRateLimiter);
  app.post('/api/customer/orders', orderPlacementRateLimiter);
  app.post('/api/ready-made/orders', orderPlacementRateLimiter);
  app.use('/api/orders/track', orderTrackRateLimiter);
  app.post('/api/alterations/request', orderPlacementRateLimiter);

  app.use('/api/orders', ordersRouter);
  app.use('/api/alterations', alterationsRouter);
  app.use('/api/payment', paymentRouter);
  app.use('/api/customer', customerRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/schema', schemaRouter);
  app.use('/api/upload', uploadRouter);
  app.use('/api/realtime', realtimeRouter);
  app.use('/api/ready-made', readyMadeRouter);
  app.get('/api/coupons/validate', couponRateLimiter, handleCouponValidation);
  app.post('/api/coupons/validate', couponRateLimiter, handleCouponValidation);
  app.use('/api/maps', mapsRouter);
  app.use('/api/contact', contactRouter);
  app.use('/api/logs', clientErrorsRouter);
  app.use('/api/admin/client-errors', adminClientErrorsRouter);

  // Auto-expire stale unpaid gateway orders every 5 minutes (45-min TTL)
  setInterval(() => {
    try {
      expireStalePendingPayments();
    } catch (err) {
      console.error('[PaymentExpiry] Sweep error:', err);
    }
  }, 5 * 60 * 1000);

  // 404 Handler for undefined API routes - MUST return JSON 404, never index.html!
  app.all('/api/*', (req, res) => {
    res.status(404).json({
      success: false,
      message: `API endpoint not found: ${req.method} ${req.path}`,
      error: 'API_ENDPOINT_NOT_FOUND'
    });
  });

  // Global Error Handler for API routes - guarantees application/json response on errors
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      return next(err);
    }
    console.error('Server error:', err);
    if (req.path.startsWith('/api/')) {
      const status = typeof err.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
      const safeMessage = status >= 500 ? 'Internal Server Error' : (err.message || 'Request Error');
      return res.status(status).json({
        success: false,
        error: safeMessage,
        code: err.code || (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR')
      });
    }
    next(err);
  });

  const publicRoot = path.join(process.cwd(), 'public');
  const publicImagesRoot = path.join(publicRoot, 'images');

  // Serve compressed WebP siblings transparently when supported by the client browser
  app.get('/images/*', (req, res, next) => {
    const accept = String(req.headers.accept || '');
    if (!accept.includes('image/webp') || !/\.(jpe?g|png)$/i.test(req.path)) {
      return next();
    }
    const webpRelPath = req.path.replace(/\.(jpe?g|png)$/i, '.webp').replace(/^\/+/, '');
    const candidatePath = path.resolve(publicRoot, webpRelPath);
    if (!candidatePath.startsWith(publicImagesRoot + path.sep)) {
      return next();
    }
    fs.access(candidatePath, fs.constants.R_OK, (err) => {
      if (err) return next();
      res.setHeader('Content-Type', 'image/webp');
      res.setHeader('Vary', 'Accept');
      res.setHeader('Cache-Control', 'public, max-age=2592000, stale-while-revalidate=86400');
      res.sendFile(candidatePath);
    });
  });

  // Serve static files from public directory (never cache sw.js so updates apply immediately)
  app.use(express.static(publicRoot, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('sw.js')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      } else if (filePath.includes(`${path.sep}images${path.sep}`) || filePath.includes(`${path.sep}diagrams${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=2592000, stale-while-revalidate=86400');
        res.setHeader('Vary', 'Accept');
      } else if (filePath.includes(`${path.sep}uploads${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=604800');
        res.setHeader('X-Content-Type-Options', 'nosniff');
      }
    }
  }));

  // Determine if running in production mode (or compiled bundle)
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    (typeof __filename !== 'undefined' && __filename.includes('dist'));

  // Vite middleware in development or static serve in production
  if (!isProduction) {
    const vitePromise = createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    const isStaticAssetRequest = (reqPath: string): boolean => {
      if (
        reqPath.startsWith('/assets/') ||
        reqPath.startsWith('/images/') ||
        reqPath.startsWith('/diagrams/') ||
        reqPath.startsWith('/uploads/')
      ) {
        return true;
      }
      return /\.(js|mjs|cjs|css|map|json|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|eot|txt|xml)$/i.test(reqPath);
    };

    app.use(express.static(distPath, {
      maxAge: '1y',
      immutable: true,
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
        }
      }
    }));

    // Never serve index.html for missing JS/CSS chunks or static asset paths
    app.get('*', (req, res) => {
      if (isStaticAssetRequest(req.path)) {
        return res.status(404).type('text/plain').send('Asset not found');
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Start listening immediately so pre-warmer health checks on port 3000 never time out
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Digital Dorji server running on http://0.0.0.0:${PORT}`);
  });

  server.on('error', (err) => {
    console.error('HTTP Server error:', err);
  });

  const handleGracefulShutdown = async (signal: string) => {
    console.log(`Received ${signal}, flushing database writes and shutting down...`);
    try {
      await db.close();
    } catch (err) {
      console.error('Error closing database pool:', err);
    }
    server.close(() => {
      process.exit(0);
    });
  };

  process.once('SIGTERM', () => { void handleGracefulShutdown('SIGTERM'); });
  process.once('SIGINT', () => { void handleGracefulShutdown('SIGINT'); });
}

let isFatalExiting = false;
process.on('uncaughtException', (err) => {
  console.error('Fatal Uncaught Exception — flushing database and shutting down:', err);
  if (isFatalExiting) return;
  isFatalExiting = true;
  const forceExitTimer = setTimeout(() => process.exit(1), 3000);
  forceExitTimer.unref();
  void db.close().catch(() => {}).finally(() => {
    clearTimeout(forceExitTimer);
    process.exit(1);
  });
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection:', reason);
});

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

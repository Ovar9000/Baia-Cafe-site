import { resolve } from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import url from 'url';
import fs from 'fs';
import path from 'path';
import { injectSiteInfo } from './src/utils/injectSiteInfo.js';

// Automatically load local .env variables into Node's process.env for local dev server API endpoints
try {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf-8');
    envContent.split('\n').forEach(line => {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
        const [key, ...rest] = trimmed.split('=');
        const val = rest.join('=').trim().replace(/^["']|["']$/g, '');
        if (!process.env[key.trim()]) {
          process.env[key.trim()] = val;
        }
      }
    });
  }
} catch (e) {
  // Ignore in environments without local file access
}

// Vite dev server API simulation plugin to test /api endpoints locally
function devApiPlugin() {
  return {
    name: 'baia-dev-api-router',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const parsedUrl = url.parse(req.url, true);
        const pathname = parsedUrl.pathname;
        if (pathname === '/menu' || pathname === '/menu/') {
          res.writeHead(302, { Location: '/#menu' });
          return res.end();
        }
        if (pathname === '/location' || pathname === '/location/') {
          res.writeHead(302, { Location: '/#location' });
          return res.end();
        }
        const multiPages = ['/claim', '/card', '/admin', '/admin/rewards', '/admin/activity', '/admin/winners', '/privacy', '/terms', '/floating-cottage', '/3d'];
        if (multiPages.includes(pathname)) {
          req.url = `${pathname}/` + (parsedUrl.search || '') + (parsedUrl.hash || '');
        }
        next();
      });

      server.middlewares.use(async (req, res, next) => {
        const parsedUrl = url.parse(req.url, true);
        const pathname = parsedUrl.pathname;

        if (!pathname.startsWith('/api/')) {
          return next();
        }

        const endpoint = pathname.replace('/api/', '').split('?')[0];
        let handlerModule;

        try {
          if (endpoint === 'claim-stamp') {
            handlerModule = await import('./api/claim-stamp.js');
          } else if (endpoint === 'redeem-reward') {
            handlerModule = await import('./api/redeem-reward.js');
          } else if (endpoint === 'admin-token') {
            handlerModule = await import('./api/admin-token.js');
          } else if (endpoint === 'admin-manual-stamp') {
            handlerModule = await import('./api/admin-manual-stamp.js');
          } else if (endpoint === 'admin-rewards') {
            handlerModule = await import('./api/admin-rewards.js');
          } else if (endpoint === 'admin-activity') {
            handlerModule = await import('./api/admin-activity.js');
          } else if (endpoint === 'admin-game-winners') {
            handlerModule = await import('./api/admin-game-winners.js');
          } else if (endpoint === 'game-winner') {
            handlerModule = await import('./api/game-winner.js');
          } else if (endpoint === 'delete-account') {
            handlerModule = await import('./api/delete-account.js');
          } else {
            return next();
          }

          // Parse JSON body if POST
          let body = {};
          if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
            const buffers = [];
            for await (const chunk of req) {
              buffers.push(chunk);
            }
            const dataStr = Buffer.concat(buffers).toString();
            try {
              body = dataStr ? JSON.parse(dataStr) : {};
            } catch (e) {
              body = {};
            }
          }

          req.body = body;
          req.query = parsedUrl.query;

          // Polyfill Express/Vercel response helpers for Vite Connect middleware
          res.status = function (code) {
            this.statusCode = code;
            return this;
          };
          res.json = function (jsonObj) {
            this.setHeader('Content-Type', 'application/json');
            this.end(JSON.stringify(jsonObj));
            return this;
          };

          const handler = handlerModule.default || handlerModule;
          await handler(req, res);
        } catch (err) {
          console.error(`Error executing dev API /api/${endpoint}:`, err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err.message || 'Internal dev API error' }));
          }
        }
      });
    }
  };
}

// Fills hours in index.html (meta description, JSON-LD, fallback text) from
// src/data/siteInfo.js so crawlers and link previews never see stale hours.
function siteInfoHtmlPlugin() {
  return {
    name: 'baia-site-info-html',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => injectSiteInfo(html)
    }
  };
}

export default defineConfig({
  base: '/',
  plugins: [
    react(),
    devApiPlugin(),
    siteInfoHtmlPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['favicon.ico', 'icons/icon-192.png', 'images/Logo.webp', 'images/Logo-black.webp'],
      workbox: {
        navigateFallback: null,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        globIgnores: [
          'admin/**',
          '**/admin/**',
          '**/AdminPortal*.js',
          '**/QrScanner*.js',
          '**/adminRewards*.js',
          '**/adminActivity*.js',
          '**/adminWinners*.js',
          '**/admin-*.js',
          '**/three*.js',
          '**/GLTFLoader*.js',
          '**/meshopt*.js',
          '**/BufferGeometryUtils*.js',
          '**/RoundedBoxGeometry*.js',
          '**/RoomEnvironment*.js',
          '**/heroScene*.js',
          '3d/**',
          '**/drinks3d*',
          'floating-cottage/**',
          '**/floatingCottage*.js',
          'terms/**',
          '**/terms*.js',
          'privacy/**',
          '**/privacy*.js'
        ]
      },
      manifest: {
        name: 'Baia Café — Digital Loyalty Card',
        short_name: 'Baia Loyalty',
        description: 'Collect daily coffee stamps and unlock free drinks at Baia Café.',
        theme_color: '#16255C',
        background_color: '#FAF4EB',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/card/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          }
        ]
      }
    })
  ],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        card: resolve(__dirname, 'card/index.html'),
        claim: resolve(__dirname, 'claim/index.html'),
        admin: resolve(__dirname, 'admin/index.html'),
        adminRewards: resolve(__dirname, 'admin/rewards/index.html'),
        adminActivity: resolve(__dirname, 'admin/activity/index.html'),
        adminWinners: resolve(__dirname, 'admin/winners/index.html'),
        privacy: resolve(__dirname, 'privacy/index.html'),
        terms: resolve(__dirname, 'terms/index.html'),
        floatingCottage: resolve(__dirname, 'floating-cottage/index.html'),
        drinks3d: resolve(__dirname, '3d/index.html')
      }
    }
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    open: false
  }
});

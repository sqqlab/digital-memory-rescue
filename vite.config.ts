import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSTATION_HTML = path.join(__dirname, 'design-explorations', 'review-workstation.html');
const NOTES_JSON = path.join(__dirname, '.review-notes.json');

/**
 * Dev-only two-way review bridge (never included in production `dist/` builds).
 * - GET  /__review        -> serves the interactive preview & annotation workstation
 * - GET  /__review/notes  -> loads saved annotation notes from `.review-notes.json`
 * - POST /__review/notes  -> saves annotation notes directly to `.review-notes.json`
 */
function reviewWorkstationPlugin(): Plugin {
  return {
    name: 'digital-memory-rescue-review-workstation',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0];

        if (url === '/__review' || url === '/__review/') {
          if (!fs.existsSync(WORKSTATION_HTML)) {
            res.statusCode = 404;
            res.end('Review workstation HTML not found.');
            return;
          }
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(fs.readFileSync(WORKSTATION_HTML, 'utf-8'));
          return;
        }

        if (url === '/__review/notes') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');

          if (req.method === 'GET') {
            if (fs.existsSync(NOTES_JSON)) {
              res.end(fs.readFileSync(NOTES_JSON, 'utf-8'));
            } else {
              res.end(JSON.stringify({ revision: 'v9', updatedAt: null, notes: [] }));
            }
            return;
          }

          if (req.method === 'POST') {
            let body = '';
            req.on('data', (chunk) => {
              body += chunk;
            });
            req.on('end', () => {
              try {
                const parsed = JSON.parse(body);
                const payload = {
                  revision: parsed.revision ?? 'v9',
                  updatedAt: new Date().toISOString(),
                  notes: Array.isArray(parsed.notes) ? parsed.notes : [],
                };
                fs.writeFileSync(NOTES_JSON, JSON.stringify(payload, null, 2), 'utf-8');
                res.statusCode = 200;
                res.end(JSON.stringify({ ok: true, updatedAt: payload.updatedAt }));
              } catch (err) {
                res.statusCode = 400;
                res.end(JSON.stringify({ ok: false, error: String(err) }));
              }
            });
            return;
          }
        }

        next();
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), reviewWorkstationPlugin()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});

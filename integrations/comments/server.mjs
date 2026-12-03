// The comments integration itself. index.mjs re-imports this file fresh on every config load,
// so edits here take effect when Astro reloads its config — no full dev-server restart needed.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function createIntegration({ dir = 'comments' } = {}) {
  let root, base;
  return {
    name: 'comments',
    hooks: {
      'astro:config:setup': ({ command, config, addDevToolbarApp, updateConfig }) => {
        if (command !== 'dev') return;
        root = fileURLToPath(config.root);
        base = config.base.endsWith('/') ? config.base : `${config.base}/`;
        // A button in Astro's dev toolbar (dev only: the toolbar never ships in a build)
        addDevToolbarApp({
          id: 'comments',
          name: 'Comments',
          icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
          entrypoint: new URL('./client.js', import.meta.url),
        });
        // A pre-enforced Vite plugin, so the API is reached before Astro's own route handler
        updateConfig({ vite: { plugins: [{ name: 'comments-api', enforce: 'pre', configureServer: api }] } });
      },
    },
  };

  function api(server) {
        const notesDir = path.join(root, dir);
        const notesFile = path.join(notesDir, 'comments.json');
        // Never treat an unreadable file as empty: that would let the next save wipe every comment
        const read = () => {
          if (!fs.existsSync(notesFile)) return [];
          const list = JSON.parse(fs.readFileSync(notesFile, 'utf8'));
          if (!Array.isArray(list)) throw new Error(`${notesFile} is not a list of comments`);
          return list;
        };
        // Keep the previous version as a backup, and write via a temp file so a crash mid-write can't truncate it
        const write = (list) => {
          fs.mkdirSync(notesDir, { recursive: true });
          if (fs.existsSync(notesFile)) fs.copyFileSync(notesFile, path.join(notesDir, 'comments.backup.json'));
          const tmp = `${notesFile}.tmp`;
          fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
          fs.renameSync(tmp, notesFile);
          return list;
        };
        const body = (req) => new Promise((res, rej) => {
          let s = '';
          req.on('data', (c) => (s += c));
          req.on('end', () => { try { res(s ? JSON.parse(s) : {}); } catch (e) { rej(e); } });
          req.on('error', rej);
        });

        // Astro may strip the base before custom middleware runs, so accept the path with or without it
        const prefix = new RegExp(`^(?:${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|/)__comments(?=/|\\?|$)`);
        server.middlewares.use(async (req, res, next) => {
          const m = (req.url || '').match(prefix);
          if (!m) return next();
          const send = (data, code = 200) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
          try {
            const [, action, id] = (req.url.slice(m[0].length) || '/').split('?')[0].split('/').map(decodeURIComponent);
            if (req.method === 'GET' && !action) return send(read());
            if (req.method !== 'POST') return send({ error: 'Not found' }, 404);
            if (action === 'add') {
              const n = await body(req), list = read();
              const note = { id: `c${Date.now().toString(36)}`, n: list.reduce((m, c) => Math.max(m, c.n || 0), 0) + 1, created: new Date().toISOString(), status: 'open', ...n };
              return send(write([...list, note]));
            }
            if (action === 'update') {
              const patch = await body(req);
              return send(write(read().map((c) => (c.id === id ? { ...c, ...patch, updated: new Date().toISOString() } : c))));
            }
            if (action === 'delete') return send(write(read().filter((c) => c.id !== id)));
            if (action === 'reveal') {
              if (!fs.existsSync(notesFile)) write([]);
              const [cmd, args] = process.platform === 'darwin' ? ['open', ['-R', notesFile]] : process.platform === 'win32' ? ['explorer', [`/select,${notesFile}`]] : ['xdg-open', [notesDir]];
              execFile(cmd, args, () => {});
              return send({ ok: true });
            }
            send({ error: 'Not found' }, 404);
          } catch (e) {
            send({ error: e.message }, 500);
          }
        });
  }
}

import './build.ts';
import {resolve, sep} from 'node:path';
const root = resolve(import.meta.dir, '../dist');
const server = Bun.serve({
  hostname: '127.0.0.1', port: 4173,
  async fetch(request) {
    let path: string;
    try { path = resolve(root, '.' + decodeURIComponent(new URL(request.url).pathname)); }
    catch { return new Response('Bad path', {status: 400}); }
    if (path !== root && !path.startsWith(root + sep)) return new Response('Not found', {status: 404});
    if (path === root) path = resolve(root, 'index.html');
    const file = Bun.file(path);
    if (!(await file.exists())) return new Response('Not found', {status: 404});
    return new Response(file, {headers: {'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'}});
  },
});
console.log(`Super 6 Inspector: ${server.url} (stops automatically after 2 hours)`);
setTimeout(() => { server.stop(true); process.exit(0); }, 2 * 60 * 60 * 1000);
process.on('SIGINT', () => {server.stop(true); process.exit(0);});
process.on('SIGTERM', () => {server.stop(true); process.exit(0);});

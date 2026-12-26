/* 04-能力中心 · 本地联调用的临时演示服务（仅测试用；集成版由 01 演示服务同源提供 /demo/v1/state）
 * 用途：把 04 的 site/ucc 以同源 http 托管，并按 01 契约返回 fixture-state.json；
 *       额外提供 /__test/state（POST 替换当前状态）与 /__test/requests（GET 读取 /demo/v1/state 读取次数），
 *       仅用于本目录可复验测试，页面代码不感知、不读取任何夹具文件。
 * 用法：node serve.mjs   （默认 http://127.0.0.1:18871/index.html，可用 PORT / FIXTURE 环境变量覆盖）
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(__dirname, '..', 'site', 'ucc');
const FIXTURE = process.env.FIXTURE || path.join(__dirname, 'fixture-state.json');
const PORT = Number(process.env.PORT || 18871);
let state = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
let stateRequests = 0;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/demo/v1/state' && req.method === 'GET') {
    stateRequests++;
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(state));
    return;
  }
  if (u.pathname === '/__test/state' && req.method === 'POST') {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      try { state = JSON.parse(b); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, revision: state.revision, events: (state.events || []).length })); }
      catch (e) { res.writeHead(400); res.end('bad json'); }
    });
    return;
  }
  if (u.pathname === '/__test/reset' && req.method === 'POST') {
    state = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
    stateRequests = 0;
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true }));
    return;
  }
  if (u.pathname === '/__test/requests' && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ stateRequests }));
    return;
  }
  let rel = decodeURIComponent(u.pathname);
  if (rel.startsWith('/site/ucc/')) rel = rel.slice('/site/ucc'.length);
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.normalize(path.join(SITE, rel));
  if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
server.listen(PORT, '127.0.0.1', () => console.log('ucc-demo dev server: http://127.0.0.1:' + PORT + '/index.html'));
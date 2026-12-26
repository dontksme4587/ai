// 最小 CDP 驱动（03 自动化第三批产品实测用）：启动本机 Chrome headless（独立 profile、独立回环端口）。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = process.env.B3_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

export function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

export async function launch(opts) {
  opts = opts || {};
  const port = opts.port || 9365;
  const dir = opts.profileDir || fs.mkdtempSync(path.join(os.tmpdir(), 'demo03-chrome-'));
  const args = [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + port, '--user-data-dir=' + dir,
    '--window-size=' + (opts.width || 1600) + ',' + (opts.height || 1000),
    '--hide-scrollbars', '--disable-extensions', '--no-proxy-server', '--proxy-bypass-list=<-loopback>', opts.url
  ];
  const proc = spawn(CHROME, args, { stdio: 'ignore' });
  let target = null;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/json');
      const list = await r.json();
      target = list.find((t) => t.type === 'page');
      if (target) break;
    } catch (e) { /* 等待启动 */ }
    await sleep(250);
  }
  if (!target) { try { proc.kill(); } catch (e) {} throw new Error('Chrome 未就绪（端口 ' + port + '）'); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const errors = [];
  const consoleErrors = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.rej(new Error(msg.error.message)); else p.res(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      errors.push((d.exception && d.exception.description) || d.text || 'exception');
    }
    if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'assert')) {
      consoleErrors.push(msg.params.args.map((a) => a.value || a.description || '').join(' '));
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      consoleErrors.push(msg.params.entry.text + (msg.params.entry.url ? ' @ ' + msg.params.entry.url : ''));
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('DOM.enable');
  const api = {
    send, errors, consoleErrors, dir, port,
    async ev(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) {
        const d = r.exceptionDetails;
        throw new Error('页面执行失败: ' + ((d.exception && d.exception.description) || d.text) + '\n表达式: ' + expr.slice(0, 300));
      }
      return r.result.value;
    },
    async waitFor(expr, timeoutMs = 15000, label = '') {
      const t0 = Date.now();
      while (Date.now() - t0 < timeoutMs) {
        try { if (await api.ev(expr)) return true; } catch (e) { /* 继续等待 */ }
        await sleep(200);
      }
      throw new Error('等待超时' + (label ? '：' + label : '') + ' 表达式=' + expr.slice(0, 160));
    },
    async shot(file) {
      const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
      return file;
    },
    async metrics(width, height) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
    },
    async close() {
      try { ws.close(); } catch (e) { /* ignore */ }
      await sleep(200);
      try { proc.kill(); } catch (e) { /* ignore */ }
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
    }
  };
  return api;
}

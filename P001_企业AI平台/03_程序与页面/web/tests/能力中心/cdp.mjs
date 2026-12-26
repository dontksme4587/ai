import fs from 'node:fs';
export const PORT = process.env.CDP_PORT || '9363';
export async function connect() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((x) => x.type === 'page');
  if (!page) throw new Error('no page target: ' + JSON.stringify(list));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let seq = 0; const pending = new Map(); const events = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    } else if (msg.method) {
      events.push(msg);
    }
  };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  function send(method, params = {}) {
    const id = ++seq; ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
  }
  async function evaluate(expression, awaitPromise = true) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  }
  async function waitFor(expr, timeoutMs = 12000, stepMs = 180) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      try { if (await evaluate(expr)) return true; } catch (e) { /* retry */ }
      await new Promise((r) => setTimeout(r, stepMs));
    }
    throw new Error('waitFor timeout: ' + expr);
  }
  async function ready(url, w = 1600, h = 900, readyExpr = 'window.UCCP_READY===true') {
    await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url });
    await waitFor('document.readyState==="complete" && !!(' + readyExpr + ')', 20000);
  }
  async function screenshot(file, w = 1600, h = 900) {
    if (w && h) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await new Promise((r) => setTimeout(r, 260));
    }
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  }
  async function clickAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  /* 真实鼠标点击：按元素中心坐标派发 mouse 事件（非 JS click()） */
  async function clickSelector(selector, nth = 0) {
    const box = await evaluate(`(function(){ const els=document.querySelectorAll(${JSON.stringify(selector)}); const el=els[${nth}]; if(!el) return null; el.scrollIntoView({block:'center',inline:'center'}); const r=el.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2, w:r.width, h:r.height}; })()`);
    if (!box) throw new Error('selector not found: ' + selector + ' #' + nth);
    await new Promise((r) => setTimeout(r, 120));
    await clickAt(box.x, box.y);
    await new Promise((r) => setTimeout(r, 180));
    return box;
  }
  async function typeText(text) {
    await send('Input.insertText', { text });
  }
  async function key(k, code, vk) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: code || k, windowsVirtualKeyCode: vk });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: code || k, windowsVirtualKeyCode: vk });
  }
  return { send, evaluate, waitFor, ready, screenshot, events, clickAt, clickSelector, typeText, key };
}
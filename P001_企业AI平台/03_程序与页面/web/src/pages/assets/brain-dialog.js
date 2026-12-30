const BrainDialog = (() => {
  function open(kind, message, initial = '', title = '', action = '') {
    return new Promise(resolve => {
      const dlg = document.createElement('dialog');
      dlg.className = 'brain-dialog';
      const inputMode = kind === 'input';
      const notice = kind === 'notice';
      const danger = !notice && /^(删除|从当前草稿删除|停用|确认停用|放弃|解除)/.test(message);
      dlg.innerHTML = '<form><h2></h2><p></p><input autocomplete="off"><div><button type="button">取消</button><button type="submit"></button></div></form>';
      const heading = dlg.querySelector('h2');
      const input = dlg.querySelector('input');
      const [cancel, accept] = dlg.querySelectorAll('button');
      heading.textContent = title || (inputMode ? message : notice ? '操作提示' : '确认操作');
      dlg.setAttribute('aria-label', heading.textContent);
      const body = dlg.querySelector('p');
      body.textContent = message;
      body.hidden = inputMode && !title;
      input.hidden = !inputMode;
      if (inputMode) {
        input.value = initial;
        input.setAttribute('aria-label', message);
      }
      cancel.hidden = notice;
      accept.textContent = action || (notice ? '知道了' : '确定');
      accept.className = danger ? 'danger' : 'accept';
      cancel.onclick = () => dlg.close();
      dlg.querySelector('form').onsubmit = e => {
        e.preventDefault();
        dlg.close('ok');
      };
      dlg.onclose = () => {
        const ok = dlg.returnValue === 'ok';
        dlg.remove();
        resolve(inputMode ? (ok ? input.value : null) : ok);
      };
      document.body.append(dlg);
      dlg.showModal();
      if (inputMode) { input.focus(); input.select(); }
      else (notice ? accept : cancel).focus();
    });
  }
  return {
    ask: (message, title, action) => open('ask', message, '', title, action),
    input: (message, initial, title) => open('input', message, initial, title),
    notice: message => open('notice', message)
  };
})();
async function deleteAsset(kind, id) {
  const ids = Array.isArray(id) ? id : [id];
  async function request(options) {
    const res = await fetch('/api/brain/delete', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({kind, ids, ...options})
    });
    const result = await res.json();
    if (res.status === 404 && result.error?.code === 'NOT_FOUND') {
      throw new Error('当前服务未加载删除接口，本次未删除。请先关闭旧开发服务，再运行「启动开发.cmd」并刷新页面。');
    }
    if (!res.ok) throw new Error(result.error?.message || '删除失败，请刷新后重试。');
    return result;
  }
  try {
    const {names, blocked, token} = await request({preview: true});
    if (blocked.length) {
      return BrainDialog.notice(['未删除。请先解除引用或删除引用者。',
        ...blocked, '已发布的引用者修改后需重新发布。',
        ids.length > 1 ? '本批次全部保留，可取消勾选被引用的源表后重试。' : ''].join('\n'));
    }
    const scope = kind === 'table' ? '只删除平台中的源表接入配置及版本，源系统数据不变。' :
      '将从目录删除该对象或模型的所有版本，包括草稿和已发布版本。';
    if (!await BrainDialog.ask([...names, scope, '删除后无法在页面撤销。'].join('\n'), '确认删除', '确认删除')) return;
    const result = await request({token});
    if (!ids.every(key => result.deleted?.includes(key))) throw new Error('未确认删除结果，请刷新核对。');
    await BrainDialog.notice('已删除 ' + result.deleted.length + ' 项。');
    location.reload();
  } catch (error) {
    await BrainDialog.notice(error.message);
  }
}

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
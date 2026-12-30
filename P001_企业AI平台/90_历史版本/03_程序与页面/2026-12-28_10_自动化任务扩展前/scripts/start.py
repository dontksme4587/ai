from pathlib import Path
import errno, os, sys, threading, webbrowser
root = Path(__file__).resolve().parent
sys.path.insert(0, str(root.parent / 'api/src/modules/brain'))
import app

def open_page(port):
    url = f'http://127.0.0.1:{port}/#brain'
    print(url, '  Ctrl+C 停止')
    threading.Thread(target=webbrowser.open, args=(url,), daemon=True).start()

if __name__ == '__main__':
    data = Path(os.environ['LOCALAPPDATA']) / 'P001' / 'development-02'
    sys.argv = ['app.py','--port','18459','--data-dir',str(data),'--site-dir',str(root.parent/'web/src/pages'),'--build','p001-clean-02']
    try:
        app.main(on_ready=open_page)
    except OSError as exc:
        if exc.errno != errno.EADDRINUSE and getattr(exc, 'winerror', None) != 10048:
            raise
        sys.exit('开发端口已被占用，未启动新服务。请先关闭原开发服务，再运行「启动开发.cmd」。')

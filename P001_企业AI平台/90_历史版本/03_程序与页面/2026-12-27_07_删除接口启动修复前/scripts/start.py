from pathlib import Path
import os, sys, threading, time, webbrowser, urllib.request
root = Path(__file__).resolve().parent
sys.path.insert(0, str(root.parent / 'api/src/modules/brain'))
import app

def open_page():
    for _ in range(50):
        time.sleep(.2)
        try:
            with urllib.request.urlopen('http://127.0.0.1:18459/api/v1/health',timeout=1) as response:
                if b'p001-clean-02' in response.read():
                    webbrowser.open('http://127.0.0.1:18459/#brain')
                    return
        except OSError:
            pass

if __name__ == '__main__':
    data = Path(os.environ['LOCALAPPDATA']) / 'P001' / 'development-02'
    sys.argv = ['app.py','--port','18459','--data-dir',str(data),'--site-dir',str(root.parent/'web/src/pages'),'--build','p001-clean-02']
    print('http://127.0.0.1:18459/#brain   Ctrl+C 停止')
    threading.Thread(target=open_page,daemon=True).start()
    app.main()

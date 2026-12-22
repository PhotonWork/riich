"""One user-started, isolated Chrome replay window. No browser credentials in the app."""
import atexit
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import threading

ROOT = Path(__file__).resolve().parent
guard = threading.Lock()
active = None
owner = None
busy = False

def _node():
    for path in (ROOT/"runtime"/"node.exe" if os.name=="nt" else None, os.environ.get("RIICH_NODE"), shutil.which("node"), "/opt/homebrew/bin/node",
                 "/usr/local/bin/node", Path.home()/".cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"):
        if path and os.access(path,os.X_OK):
            return str(path)
    raise ValueError("浏览器读取需要 Node.js 24 和 Chrome。")

def _terminate(p):
    if not p or p.poll() is not None:
        return
    # Let the helper close its temporary browser context, also on Windows.
    try:
        p.stdin.close()
    except OSError:
        pass
    try:
        p.wait(timeout=4)
    except subprocess.TimeoutExpired:
        p.kill()
        p.wait()

@atexit.register
def shutdown():
    _terminate(active)

def browser_command(data):
    global active, owner, busy
    session=data.get('session','')
    op=data.get('op')
    if not isinstance(session,str) or not re.fullmatch(r'[a-f0-9-]{36}',session) or op not in ('collect','prepare','read','stop'):
        raise ValueError("未知浏览器任务")
    with guard:
        if op=='stop':
            if owner==session:
                _terminate(active)
                active=owner=None
                busy=False
            return {"stopped":True}
        if active and active.poll() is None and (owner!=session or busy):
            raise ValueError("已有浏览器查询在运行，请先停止。")
        if not active or active.poll() is not None:
            if op=='read':
                raise ValueError("浏览器会话已结束，请重新开始。")
            if not (ROOT/'node_modules/playwright-core').exists():
                raise ValueError("浏览器组件未安装，请在雀研项目目录运行 pnpm install。")
            active=subprocess.Popen([_node(),'--experimental-strip-types','browser/start.mjs'],
                cwd=str(ROOT),stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0),
                env={k:v for k,v in os.environ.items() if k.upper() in (
                    'PATH','HOME','LANG','TMPDIR','USER','LOGNAME','DISPLAY','SYSTEMROOT','WINDIR',
                    'USERPROFILE','TEMP','TMP','APPDATA','LOCALAPPDATA','PROGRAMFILES',
                    'PROGRAMFILES(X86)','PROGRAMW6432','COMSPEC','PATHEXT','USERNAME','SYSTEMDRIVE'
                )})
            owner=session
        p=active
        busy=True
    try:
        command={key:data.get(key) for key in ('op','id','url','urls','limit')}
        p.stdin.write(json.dumps(command).encode()+b'\n')
        p.stdin.flush()
        line=p.stdout.readline(12*1024*1024)
        if not line:
            raise ValueError("浏览器窗口已关闭或组件启动失败。")
        result=json.loads(line)
        if result.get('error'):
            raise ValueError(result['error'])
        return result
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError("回放窗口已断开，请重新读取。") from exc
    finally:
        with guard:
            if active==p:
                busy=False

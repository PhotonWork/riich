"""Small localhost-only adapter for public nickname search and Mikiri inference."""
import gzip
from browser_bridge import browser_command
import io
import json
import os
from pathlib import Path
import platform
import subprocess
import threading
import time
from urllib.parse import quote
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
WINDOWS = platform.system() == "Windows"
BIN = ROOT / "native" / ("mikiri-cli.exe" if WINDOWS else "mikiri-cli")
MODEL = ROOT / "public" / "models" / "riichi-4p-2612.safetensors"
API = "https://5-data.amae-koromo.com/api/v2/pl4/"
NATIVE = (platform.system(), platform.machine().lower()) in {
    ("Darwin", "arm64"), ("Windows", "amd64"), ("Windows", "x86_64")
} and BIN.is_file() and os.access(BIN, os.X_OK)
slots = threading.BoundedSemaphore(4)
remote_lock = threading.Lock()
last_search = -float("inf")

def search(name):
    global last_search
    if not name or len(name)>40 or name in ('.','..'):
        raise ValueError("请输入有效昵称")
    req=Request(API+"search_player/"+quote(name,safe="")+"?limit=8&tag=all",
                headers={"Accept":"application/json","User-Agent":"Riich/1.0"})
    with remote_lock:
        if time.monotonic()-last_search<1.1:
            raise ValueError("请稍后再查")
        last_search=time.monotonic()
        try:
            with urlopen(req,timeout=10) as response:
                raw=response.read(65536)
        except HTTPError as e:
            if e.code in (401,403,429):
                raise ValueError("牌谱屋要求授权或限流，可直接使用本地牌谱")
            raise
    if raw.startswith(b"\x1f\x8b"):
        raw=gzip.GzipFile(fileobj=io.BytesIO(raw)).read(65536)
    rows=json.loads(raw)
    if not isinstance(rows,list):
        raise ValueError("牌谱屋未返回可用结果")
    return [{"nickname":str(r["nickname"])[:40],"id":int(r["id"]),"level":int((r.get("level") or {}).get("id",0))}
            for r in rows[:8] if r.get("id") and r.get("nickname")]

def evaluate(body):
    if not NATIVE:
        raise ValueError("此设备没有原生引擎")
    seat=body.get("seat")
    batches=body.get("batches")
    if type(seat) is not int or seat not in range(4) or not isinstance(batches,list) or not 1<=len(batches)<=1200:
        raise ValueError("无效的牌谱")
    if not all(isinstance(b,list) and 0<len(b)<=512 for b in batches) or sum(map(len,batches))>12000:
        raise ValueError("事件数异常")
    lines=b"".join(json.dumps(b,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode()+b'\n' for b in batches)
    cmd=[str(BIN),"--model",str(MODEL.relative_to(ROOT)),"--seat",str(seat),"--bot","C","--analyze","--top-k","64"]
    with slots:
        r=subprocess.run(cmd,cwd=ROOT,creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0),input=lines,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=90)
    rows=r.stdout.splitlines()
    if r.returncode or len(rows)!=len(batches):
        raise ValueError("本场牌谱无法完整分析")
    return [[{"mjai":c["mjai"],"prob":c["prob"]} for c in json.loads(row)["top_k"]] for row in rows]

def handle(handler):
    def reply(code,obj):
        data=json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode()
        handler.send_response(code)
        handler.send_header("Content-Type","application/json; charset=utf-8")
        handler.send_header("Content-Length",str(len(data)))
        handler.send_header("Cache-Control","no-store")
        handler.end_headers()
        handler.wfile.write(data)
    host=handler.headers.get('Host','')
    if host not in ('127.0.0.1:5180','localhost:5180') or handler.headers.get('Origin')!='http://'+host or handler.headers.get_content_type()!='application/json':
        return reply(403,{"error":"只允许本地查询"})
    try:
        length=int(handler.headers.get("Content-Length",0))
        if not 0<length<=2*1024**2:return reply(413,{"error":"请求大小异常"})
        data=json.loads(handler.rfile.read(length))
        if handler.path=='/api/browser':
            obj=browser_command(data)
        elif handler.path=='/api/lookup':
            obj=search(str(data.get('name','')).strip())
        elif handler.path=='/api/score':
            obj=evaluate(data)
        elif handler.path=='/api/engine':
            obj={"native":NATIVE}
        else:
            return reply(404,{"error":"未知请求"})
    except (TypeError,KeyError,ValueError,AttributeError,RecursionError) as e:
        return reply(400,{"error":str(e) if type(e) is ValueError else "数据格式错误"})
    except (OSError,subprocess.TimeoutExpired):
        return reply(502,{"error":"牌谱屋暂时不可用，可直接使用本地文件" if handler.path=='/api/lookup' else "原生分析失败或超时"})
    return reply(200,obj)

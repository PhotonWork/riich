"""Exercise a running portable server with a synthetic single-seat opening."""
from hashlib import sha256
import json
from urllib.request import urlopen, Request
import re
import time

url = 'http://127.0.0.1:5180'

def get(path, data=None, mime=None):
    payload = None if data is None else json.dumps(data).encode()
    req = Request(url + path, data=payload, headers={'Origin':url,'Content-Type':'application/json'})
    with urlopen(req, timeout=25) as res:
        if mime and res.headers.get_content_type()!=mime:
            raise RuntimeError(f'Bad MIME for {path}: {res.headers.get_content_type()}')
        return res.read()

for attempt in range(25):
    try:
        index=get('/').decode()
        break
    except OSError:
        if attempt==24:
            raise
        time.sleep(1)
assert '雀研' in index and get('/player').decode()==index
for asset in re.findall(r'\./(assets/[^"]+)',index):
    assert get('/'+asset,mime='text/javascript' if asset.endswith('.js') else 'text/css')
assert get('/mikiri/mikiri.wasm',mime='application/wasm')[:4]==b'\x00asm'
assert get('/voice/ja/sora.wav',mime='audio/wav')[:4]==b'RIFF'
assert get('/tiles/1m.svg',mime='image/svg+xml')
assert sha256(get('/models/riichi-4p-2612.safetensors')).hexdigest()=='00c647edef44bccef45b5df36ee5f2181fc6070bd26253968461dcb3892bae04'
assert json.loads(get('/api/engine',{}))['native']
hand=['1m','2m','3m','4p','5pr','6p','1s','2s','3s','E','E','P','F']
events=[dict(type='start_kyoku',bakaze='E',dora_marker='1m',kyoku=1,honba=0,kyotaku=0,
             oya=0,scores=[25000]*4,tehais=[hand]+[['?']*13]*3),dict(type='tsumo',actor=0,pai='C')]
options,=json.loads(get('/api/score',dict(seat=0,batches=[events])))
assert len(options)>=2 and abs(sum(c['prob'] for c in options)-1)<1e-4
assert all(c['mjai']['pai'] in hand+['C'] for c in options[:2])
print('Windows archive: server, web assets, model, native inference passed.')

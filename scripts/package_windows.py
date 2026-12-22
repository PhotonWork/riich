"""Create the Windows x64 portable archive from an explicit allowlist."""
import argparse
from hashlib import sha256
from pathlib import Path, PurePosixPath
import tarfile
from urllib.request import Request, urlopen
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
NAME = 'Riich-Windows-x64'
MODEL = 'public/models/riichi-4p-2612.safetensors'
SOURCES = {
    'py.zip': ('https://www.python.org/ftp/python/3.14.11/python-3.14.11-embed-amd64.zip',
               '52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964'),
    'mikiri.zip': ('https://github.com/nanomena/mikiri/releases/download/v2612/Mikiri-2612-win-x64.zip',
                   '07421c270583463349ce7e20b0ec4358b713fd714bf07536cb8a0a32977876fa'),
    'node.zip': ('https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip',
                 '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'),
    'pw.tgz': ('https://registry.npmjs.org/playwright-core/-/playwright-core-1.62.1.tgz',
               '954be1e183d0ddb9748fe0d2d08b0b66a9210c74dd75c397aeb70303b9f08a00'),
}

def download(cache, name):
    path = cache / name
    url, digest = SOURCES[name]
    if not path.is_file():
        with urlopen(Request(url, headers={'User-Agent':'Riich-release'}), timeout=120) as response:
            data = response.read()
        if sha256(data).hexdigest() != digest:
            raise ValueError('Checksum mismatch for download: '+name)
        path.write_bytes(data)
    if sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError('Checksum mismatch for cached file: '+name)
    return path

def build(cache, output):
    cache.mkdir(exist_ok=True, parents=True)
    output.mkdir(exist_ok=True, parents=True)
    if sha256((ROOT / MODEL).read_bytes()).hexdigest() != '00c647edef44bccef45b5df36ee5f2181fc6070bd26253968461dcb3892bae04':
        raise ValueError('Missing or altered model')
    inputs = {name:download(cache,name) for name in SOURCES}
    dest = output / (NAME+'.zip')
    with ZipFile(dest.with_suffix('.partial'), 'w', ZIP_DEFLATED) as archive:
        def put(name,data):
            if PurePosixPath(name).is_absolute() or '..' in PurePosixPath(name).parts or '\\' in name:
                raise ValueError(name)
            item=ZipInfo(NAME+'/'+name, (2026,12,17,0,0,0))
            item.compress_type=ZIP_DEFLATED
            item.create_system=0
            item.external_attr=32
            archive.writestr(item,data)
        for name in ['Start-Riich.cmd','README.md','LICENSE','serve.py','player_api.py',
                     'browser_bridge.py','package.json','src/import/soul.ts','src/import/tenhou.ts',
                     'dist/index.html','public/pattern.svg',MODEL]:
            data=(ROOT/name).read_bytes()
            if name.endswith('.cmd'):
                data=data.replace(b'\r\n',b'\n').replace(b'\n',b'\r\n')
            put(name,data)
        for pattern in ['browser/*.mjs','public/tiles/*.svg','public/voice/ja/*.wav',
                        'public/mikiri/mikiri.*','public/licenses/*.txt','public/licenses/*.md',
                        'dist/assets/*.wasm','dist/assets/*.js','dist/assets/*.css']:
            files=sorted(ROOT.glob(pattern))
            if not files:
                raise FileNotFoundError(pattern)
            for file in files:
                put(file.relative_to(ROOT).as_posix(),file.read_bytes())
        with ZipFile(inputs['py.zip']) as py:
            for name in py.namelist():
                data=py.read(name)
                if name=='python314._pth':
                    data=b'python314.zip\r\n.\r\n..\r\n'
                put('runtime/'+name,data)
        with ZipFile(inputs['mikiri.zip']) as mikiri:
            for name in ['mikiri-cli.exe','mikiri.json','LICENSE']:
                put('native/'+name,mikiri.read('Mikiri-2612-win-x64/'+name))
        with ZipFile(inputs['node.zip']) as node:
            for name in ['node.exe','LICENSE']:
                put('runtime/'+('NODE-LICENSE.txt' if name=='LICENSE' else name),
                    node.read('node-v24.24.0-win-x64/'+name))
        with tarfile.open(inputs['pw.tgz'],'r:gz') as playwright:
            for member in playwright:
                if member.isfile():
                    path=PurePosixPath(member.name).relative_to('package')
                    put('node_modules/playwright-core/'+str(path),playwright.extractfile(member).read())
        put('使用说明.txt', (ROOT/'scripts/windows.txt').read_text(encoding='utf8').replace('\n','\r\n').encode('utf-8-sig'))
    dest.with_suffix('.partial').replace(dest)
    checksum=sha256(dest.read_bytes()).hexdigest()+'  '+dest.name
    (output/'SHA256SUMS.txt').write_bytes((checksum+'\n').encode('ascii'))
    print(checksum)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--cache',type=Path,default=ROOT/'.build-cache')
    parser.add_argument('--output',type=Path,default=ROOT/'release')
    options=parser.parse_args()
    build(options.cache,options.output)

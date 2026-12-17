"""Bundle the built workspace with a pinned Windows x64 Electron distribution."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from hashlib import sha256
from urllib.request import urlretrieve
import json
import sys

root = Path(__file__).resolve().parents[1]
version = '45.8.1'
filename = f'electron-v{version}-win32-x64.zip'
runtime = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'windows' / filename
output = root.parent / 'Axiom-Windows-x64.zip'
if not runtime.exists():
    urlretrieve(f'https://github.com/electron/electron/releases/download/v{version}/{filename}', runtime)
if sha256(runtime.read_bytes()).hexdigest() != '79952d052efe63056a11e868b1261585222a2bad42591d92ee90e7c0e10d1178':
    raise SystemExit('Windows runtime checksum mismatch')
if not (root / 'dist/app.js').is_file():
    raise SystemExit('Run npm run build first')
base = 'Axiom/resources/app/'
with ZipFile(runtime) as source, ZipFile(output, 'w', ZIP_DEFLATED, compresslevel=5) as dest:
    for name in source.namelist():
        if name.endswith('/') or name == 'resources/default_app.asar':
            continue
        dest.writestr('Axiom/' + ('Axiom.exe' if name == 'electron.exe' else name), source.read(name))
    manifest = dict(name='axiom', productName='Axiom', version=json.loads((root/'package.json').read_text())['version'], main='windows/start.cjs', type='module')
    dest.writestr(base+'package.json', json.dumps(manifest))
    for name in ['windows/main.cjs','windows/start.cjs','bootstrap.mjs','updates.mjs','server.mjs']:
        dest.write(root/name, base+name)
    for file in (root/'dist').rglob('*'):
        if file.is_file() and not file.is_symlink() and (file.parent.name=='fonts' or file.name in ['app.js','index.html','app.css','axiom.svg','mathlive.min.js'] or file.suffix=='.txt'):
            dest.write(file,base+file.relative_to(root).as_posix())
    dest.write(root/'windows/README.txt','Axiom/README.txt')
    dest.write(root/'desktop/LICENSE','Axiom/AXIOM-LICENSE.txt')
    dest.writestr('Axiom/axiom-mcp.cmd','@echo off\r\nsetlocal\r\nset "ELECTRON_RUN_AS_NODE=1"\r\n"%~dp0Axiom.exe" "%~dp0resources\\app\\bootstrap.mjs" mcp\r\n')
print(output)

"""Check client artifacts without echoing matched credential material."""
import base64
import json
import re
import sys
import zipfile
from pathlib import Path

def check(name, data):
    forbidden = (b'atlas_private_canary', b'-----BEGIN PRIVATE KEY-----')
    if any(s in data for s in forbidden) or re.search(rb'sb_secret_[a-zA-Z0-9_-]{15,}',data):
        raise SystemExit('Privileged material detected in '+name)
    for payload in re.findall(rb'eyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+',data):
        try:
            role=json.loads(base64.urlsafe_b64decode(payload+b'===')).get('role')
        except (ValueError,AttributeError,UnicodeDecodeError):
            continue
        if role=='service_role':
            raise SystemExit('Privileged JWT detected in '+name)

for arg in sys.argv[1:]:
    path=Path(arg)
    if path.is_dir():
        for item in path.rglob('*'):
            if item.is_file() and item.suffix in ('.js','.map','.html','.json') and 'models' not in item.parts:
                check(str(item),item.read_bytes())
    else:
        with zipfile.ZipFile(path) as archive:
            for name in archive.namelist():
                if '/models/' not in name and not name.endswith('/'):
                    check(name,archive.read(name))
print('Client artifact credential checks passed.')

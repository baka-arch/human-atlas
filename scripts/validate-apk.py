"""Check packaged bytes, including AAPT gzip handling, without installing an APK."""
import hashlib
import json
import pathlib
import re
import sys
import zipfile

ROOT=pathlib.Path(__file__).resolve().parents[1]
# Licence and attribution files that must ship (build/third-party-notices.mjs REQUIRED_NOTICES).
NOTICES=('/ATTRIBUTION.md','/LICENSE.txt','/THIRD-PARTY-NOTICES.txt','/ICON-LICENSE.txt','/fonts/Inter-LICENSE.txt')

with zipfile.ZipFile(sys.argv[1]) as apk:
    manifest=json.loads(apk.read('assets/public/native-release.json'))
    for asset in ('/fonts/InterVariable-latin.woff2',)+NOTICES:
        assert asset in manifest['hashes'],asset+' missing from the APK'
    assert apk.read('assets/public/LICENSE.txt')==(ROOT/'LICENSE').read_bytes(),'APK LICENSE.txt must equal the upstream LICENSE'
    notices=apk.read('assets/public/THIRD-PARTY-NOTICES.txt').decode()
    # Every AndroidX library compiled into the APK records its coordinate in META-INF.
    versions=[n for n in apk.namelist() if re.fullmatch(r'META-INF/androidx\.[^/_]+_[^/]+\.version',n)]
    assert versions,'no AndroidX version markers found'
    for name in versions:
        group,artifact=name[len('META-INF/'):-len('.version')].split('_',1)
        coordinate=f"{group}:{artifact}:{apk.read(name).decode().strip()}"
        assert f'- {coordinate}, ' in notices,coordinate+' is in the APK but missing from THIRD-PARTY-NOTICES.txt'
    for path,digest in manifest['hashes'].items():
        physical=manifest.get('aliases',{}).get(path,path)
        data=apk.read('assets/public'+physical)
        assert hashlib.sha256(data).hexdigest()==digest,path
    assert not any(p.startswith('assets/public/') and p.endswith('.bin') for p in apk.namelist())
    print('APK release',manifest['release'],'asset hashes, licence notices,',len(versions),'AndroidX notices and compressed-only geometry passed.')

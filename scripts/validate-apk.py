"""Check packaged bytes, including AAPT gzip handling, without installing an APK."""
import hashlib
import json
import sys
import zipfile

with zipfile.ZipFile(sys.argv[1]) as apk:
    manifest=json.loads(apk.read('assets/public/native-release.json'))
    for asset in ('/fonts/InterVariable-latin.woff2','/fonts/Inter-LICENSE.txt'):
        assert asset in manifest['hashes'],asset
    for path,digest in manifest['hashes'].items():
        physical=manifest.get('aliases',{}).get(path,path)
        data=apk.read('assets/public'+physical)
        assert hashlib.sha256(data).hexdigest()==digest,path
    assert not any(p.startswith('assets/public/') and p.endswith('.bin') for p in apk.namelist())
    print('APK release',manifest['release'],'asset hashes and compressed-only geometry passed.')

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
    # Libraries compiled into the APK leave version markers in META-INF; each must be in the notices.
    # Some AndroidX releases ship an unresolved Gradle placeholder instead of the version, so
    # those are matched by group and artifact. Unknown marker formats fail closed.
    versions=[n for n in apk.namelist() if n.startswith('META-INF/') and n.endswith('.version') and n.count('/')==1]
    assert versions,'no library version markers found'
    for name in versions:
        stem=name[len('META-INF/'):-len('.version')]
        if re.fullmatch(r'androidx\.[^_]+_.+',stem):
            group,artifact=stem.split('_',1)
        elif re.fullmatch(r'kotlinx_coroutines_[a-z_]+',stem):
            group,artifact='org.jetbrains.kotlinx',stem.replace('_','-')
        else:
            raise AssertionError('unrecognized library version marker '+name)
        version=apk.read(name).decode().strip()
        if re.fullmatch(r'[0-9][0-9A-Za-z.+-]*',version):
            listed=f'- {group}:{artifact}:{version}, ' in notices
        else:
            listed=re.search(rf'^- {re.escape(group)}:{re.escape(artifact)}:[^:,\s]+, ',notices,re.M) is not None
        assert listed,f'{group}:{artifact}:{version} is in the APK but missing from THIRD-PARTY-NOTICES.txt'
    for path,digest in manifest['hashes'].items():
        physical=manifest.get('aliases',{}).get(path,path)
        data=apk.read('assets/public'+physical)
        assert hashlib.sha256(data).hexdigest()==digest,path
    assert not any(p.startswith('assets/public/') and p.endswith('.bin') for p in apk.namelist())
    print('APK release',manifest['release'],'asset hashes, licence notices,',len(versions),'library notices and compressed-only geometry passed.')

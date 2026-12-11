"""Check the backup rules compiled into an APK with aapt2, without installing it.

The packaged manifest must keep allowBackup=false, declare no backup agent and reference
data_extraction_rules.xml (Android 12+) and backup_rules.xml (Android 11 and earlier); each packaged
rule file must exclude every app-data domain and include none. Source files: scripts/test-backup-rules.mjs.
Usage: python scripts/validate-apk-backup.py <apk>   (aapt2 from $AAPT2 or the newest SDK build-tools)
"""
import itertools
import os
import pathlib
import re
import subprocess
import sys

DOMAINS=('root','file','database','sharedpref','external','device_root','device_file','device_database','device_sharedpref')

def aapt2():
    """AAPT2 from $AAPT2 or the newest Android SDK build-tools; the check fails closed without it."""
    if os.environ.get('AAPT2'):
        return os.environ['AAPT2']
    for sdk in (os.environ.get('ANDROID_HOME'),os.environ.get('ANDROID_SDK_ROOT'),str(pathlib.Path.home()/'Android'/'Sdk')):
        tools=sorted((pathlib.Path(sdk)/'build-tools').glob('*/aapt2'),key=lambda p:[int(x) if x.isdigit() else 0 for x in re.split(r'[.-]',p.parent.name)]) if sdk else []
        if tools:
            return str(tools[-1])
    raise AssertionError('aapt2 not found: set AAPT2 or ANDROID_HOME to check the packaged backup rules')

def check_backup_rules(path):
    """The compiled manifest keeps allowBackup=false and points to packaged rules that exclude every domain."""
    tool=aapt2()
    run=lambda *args:subprocess.run([tool,*args],check=True,capture_output=True,text=True).stdout
    manifest=run('dump','xmltree','--file','AndroidManifest.xml',path)
    # The application element's own attributes are the A: lines before its first child element.
    lines=manifest.split('E: application',1)[1].splitlines()[1:]
    application='\n'.join(l for l in itertools.takewhile(lambda l:not l.strip().startswith('E:'),lines))
    attr=lambda name:re.findall(rf':{name}\(0x[0-9a-f]+\)=(\S+)',application)
    assert attr('allowBackup')==['false'],'packaged manifest must keep allowBackup=false: '+repr(attr('allowBackup'))
    assert not attr('backupAgent'),'packaged manifest must not declare a backup agent'
    resources=run('dump','resources',path)
    # aapt2 prints either "resource 0x.. xml/name -> res/xml/name.xml type=XML" (newer build-tools)
    # or the path on a following "() (file) res/... type=XML" line (older build-tools).
    files={}
    for block in re.split(r'\n(?=\s*resource 0x)',resources):
        head=re.match(r'\s*resource (0x[0-9a-f]+) xml/(\w+)(?: -> (\S+))?',block)
        file=head and (head.group(3) or (re.search(r'\(file\) (\S+)',block) or [None,None])[1])
        if head and file:
            files[head.group(1)]=(head.group(2),file)
    def rules(name,expected):
        values=attr(name)
        assert len(values)==1 and values[0].startswith('@0x'),f'packaged manifest has no {name} reference'
        resource,file=files.get(values[0][1:],(None,None))
        assert resource==expected,f'{name} points to {resource}, expected xml/{expected}'
        return run('dump','xmltree','--file',file,path)
    def excludes_everything(tree,label):
        assert 'E: include' not in tree,label+' packages an include rule'
        found=set(zip(re.findall(r'A: domain="([a-z_]+)"',tree),re.findall(r'A: path="([^"]*)"',tree)))
        for domain in DOMAINS:
            assert (domain,'.') in found,f'{label} in the APK does not exclude {domain}'
        return len(found)
    extraction=rules('dataExtractionRules','data_extraction_rules')
    assert 'E: cross-platform-transfer' not in extraction,'APK declares a cross-platform transfer'
    cloud,device=extraction.split('E: device-transfer',1)
    assert 'E: cloud-backup' in cloud and re.search(r'disableIfNoEncryptionCapabilities=(?:"true"|true)\b',cloud),'cloud-backup must require encryption'
    excludes_everything(cloud.split('E: cloud-backup',1)[1],'cloud-backup')
    excludes_everything(device,'device-transfer')
    excludes_everything(rules('fullBackupContent','backup_rules'),'full-backup-content')
    return len(DOMAINS)


if __name__=='__main__':
    domains=check_backup_rules(sys.argv[1])
    print('APK backup rules passed: allowBackup=false, no backup agent,',domains,'domains excluded from cloud backup, device transfer and legacy backup.')

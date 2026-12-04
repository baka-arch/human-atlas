"""Disposable GoTrue and PostgreSQL integration. No cloud, SMTP provider or host ports."""
import base64
import hashlib
import hmac
import json
import secrets
import subprocess
import time

def docker(*args, data=None):
    return subprocess.run(['docker',*args],input=data,text=True,check=True,
                          stdout=subprocess.PIPE).stdout.strip()

def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()

secret = secrets.token_hex(32)
containers = []
try:
    db = docker('run','-d','--rm','--network','none','-e','POSTGRES_HOST_AUTH_METHOD=trust','postgres:16-alpine')
    containers.append(db)
    for _ in range(60):
        if docker('exec',db,'cat','/proc/1/comm')=='postgres':
            break
        time.sleep(1)
    docker('exec',db,'psql','-U','postgres','-c','create schema auth')
    auth = docker('run','-d','--rm','--network','container:'+db,
                  '-e','GOTRUE_API_HOST=127.0.0.1','-e','GOTRUE_API_PORT=9999',
                  '-e','API_EXTERNAL_URL=http://127.0.0.1:9999','-e','GOTRUE_SITE_URL=http://localhost',
                  '-e','GOTRUE_DB_DRIVER=postgres','-e','GOTRUE_DB_DATABASE_URL=postgres://postgres@127.0.0.1/postgres?search_path=auth',
                  '-e','GOTRUE_JWT_SECRET='+secret,'-e','GOTRUE_EXTERNAL_EMAIL_ENABLED=true',
                  'supabase/gotrue:v2.177.0')
    containers.append(auth)
    url = 'http://127.0.0.1:9999/'
    for _ in range(45):
        if subprocess.run(['docker','exec',db,'wget','-Y','off','-qO','/dev/null',url+'health']).returncode==0:
            break
        time.sleep(1)
    def request(path,body=None,bearer=None):
        args=['exec',db,'wget','-Y','off','-qO-','--header','Content-Type: application/json']
        if bearer: args+=['--header','Authorization: Bearer '+bearer]
        if body is not None: args+=['--post-data',json.dumps(body)]
        # Tokens are ephemeral fixture data. Do not print request arguments on error.
        proc=subprocess.run(['docker',*args,url+path],capture_output=True,text=True)
        if proc.returncode: raise RuntimeError('Local GoTrue request failed at '+path)
        return json.loads(proc.stdout or '{}')
    claims={'role':'service_role','aud':'authenticated','exp':int(time.time())+300}
    payload=b64(b'{"alg":"HS256","typ":"JWT"}')+'.'+b64(json.dumps(claims).encode())
    admin=payload+'.'+b64(hmac.digest(secret.encode(),payload.encode(),hashlib.sha256))
    email='learner@example.org'
    request('admin/users',{'email':email,'email_confirm':True},admin)
    code=request('admin/generate_link',{'type':'magiclink','email':email},admin)['email_otp']
    session=request('verify',{'type':'email','email':email,'token':code})
    assert request('user',bearer=session['access_token'])['email_confirmed_at']
    rotated=request('token?grant_type=refresh_token',{'refresh_token':session['refresh_token']})
    assert rotated['user']['id']==session['user']['id']
    request('logout?scope=local',{},rotated['access_token'])
    try: request('token?grant_type=refresh_token',{'refresh_token':rotated['refresh_token']})
    except RuntimeError: pass
    else: raise AssertionError('Revoked refresh token accepted')
    print('Isolated GoTrue verified email OTP, confirmed identity, refresh and session revocation.')
finally:
    for cid in reversed(containers):
        subprocess.run(['docker','stop',cid],stdout=subprocess.DEVNULL)

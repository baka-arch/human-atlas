import assert from 'node:assert/strict';
import {pilotConfig} from '../build/auth-config.ts';

const pub={ATLAS_SUPABASE_URL:'https://atlasfixture.supabase.co', ATLAS_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_atlas_test', ATLAS_AUTH_HOST:'pilot.example.org'};
assert.equal(pilotConfig({}),null);
assert.equal(pilotConfig(pub).key,pub.ATLAS_SUPABASE_PUBLISHABLE_KEY);
for(const key of ['sb_secret_synthetic','eyJ.synthetic.legacyjwt','', 'sb_publishable_good\ninvalid']){
  assert.throws(()=>pilotConfig({...pub,ATLAS_SUPABASE_PUBLISHABLE_KEY:key}));
}
for(const host of ['https://bad.example','pilot.example.org/path','pilot.example.org@bad.example']){
  assert.throws(()=>pilotConfig({...pub,ATLAS_AUTH_HOST:host}));
}
assert.throws(()=>pilotConfig({...pub, ATLAS_SUPABASE_URL:'https://atlasfixture.supabase.co@bad.example'}));
assert.ok(!JSON.stringify(pilotConfig({...pub,SUPABASE_SERVICE_ROLE_KEY:'atlas_private_canary'})).includes('atlas_private_canary'));
console.log('Public build configuration and rejected credential cases passed.');

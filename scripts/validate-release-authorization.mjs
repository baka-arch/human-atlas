// Public-release authorization gate, separate from content provenance. Defaults to blocked.
//   node scripts/validate-release-authorization.mjs            report every target
//   node scripts/validate-release-authorization.mjs <target>   exit 1 unless <target> (web, android, ios) is authorized
// A target is authorized only with status "authorized", approvedBy, an ISO approvedOn date and a scope
// note, all set by the maintainer in RELEASE-AUTHORIZATION.json. There is no environment override.
import {readFileSync} from 'node:fs';

export const TARGETS=['web','android','ios'];
export function authorization(record){
  if(!record||record.status!=='authorized')return {ok:false,reason:'blocked (status '+(record?.status??'missing')+')'};
  for(const key of ['approvedBy','approvedOn','scope'])
    if(typeof record[key]!=='string'||!record[key].trim())return {ok:false,reason:'authorization lacks '+key};
  if(!/^\d{4}-\d{2}-\d{2}$/.test(record.approvedOn))return {ok:false,reason:'approvedOn must be YYYY-MM-DD'};
  return {ok:true,reason:`authorized by ${record.approvedBy} on ${record.approvedOn}`};
}

const file=JSON.parse(readFileSync('RELEASE-AUTHORIZATION.json','utf8'));
const targets=file.targets||{};
for(const name of Object.keys(targets))if(!TARGETS.includes(name))throw new Error('unknown release target '+name);
const wanted=process.argv[2];
if(wanted&&!TARGETS.includes(wanted)){console.error('Unknown release target '+wanted+'; use '+TARGETS.join(', '));process.exit(2);}
for(const name of wanted?[wanted]:TARGETS){
  const result=authorization(targets[name]);
  console.log(`Public release ${name}: ${result.reason}`);
  if(wanted&&!result.ok){console.error('Public release is not authorized. See RELEASE-AUTHORIZATION.md.');process.exitCode=1;}
}

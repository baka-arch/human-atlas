import {execFileSync} from 'node:child_process';
if(process.env.CAPACITOR_PLATFORM_NAME==='ios'){
 execFileSync(process.execPath,['scripts/validate-provenance.mjs','--release'],{stdio:'inherit'});
 execFileSync(process.execPath,['scripts/validate-release-authorization.mjs','ios'],{stdio:'inherit'});
}

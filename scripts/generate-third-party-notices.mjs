// Regenerates public/THIRD-PARTY-NOTICES.txt from the packages Vite actually bundles and
// the verified Android inventory in build/native-licenses.json. Review the diff before committing.
import {build} from 'vite';
process.env.THIRD_PARTY_NOTICES = 'write';
await build({logLevel: 'warn', build: {write: false}});
console.log('Wrote public/THIRD-PARTY-NOTICES.txt. Rebuild so dist and the native assets pick it up.');

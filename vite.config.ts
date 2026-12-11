import {pilotConfig} from './build/auth-config';
import {offlineBuild} from './build/offline';
import {thirdPartyNotices} from './build/third-party-notices.mjs';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
const path=(relative:string)=>fileURLToPath(new URL(relative,import.meta.url));
export default defineConfig({envPrefix:'VITE_ATLAS_URL',define:{__ATLAS_PILOT__:JSON.stringify(pilotConfig(process.env))},root:path('./web'),publicDir:path('./public'),plugins:[react(),thirdPartyNotices(path('./').replace(/\/$/,'')),offlineBuild()],resolve:{alias:{'@':path('./')}},css:{postcss:{plugins:[tailwindcss()]}},server:{watch:{usePolling:true}},build:{outDir:path('./dist'),emptyOutDir:true}});

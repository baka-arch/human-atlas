import {createHash} from 'node:crypto';
import {linkSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import type {Plugin} from 'vite';

const hash = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

export function offlineBuild(): Plugin {
  let modelDir: string;
  return {
    name: 'atlas-offline-release',
    apply: 'build',
    config() {
      const dir = 'public/models';
      const hashes = readdirSync(dir).sort().map(name => hash(readFileSync(join(dir, name))));
      modelDir = '/models/' + hash(hashes.join('')).slice(0, 20);
      return {define: {'import.meta.env.VITE_ATLAS_URL': JSON.stringify(modelDir + '/atlas.json')}};
    },
    writeBundle({dir}, bundle) {
      if (!dir) throw new Error('Static output directory required');
      const output = (url: string) => join(dir, url);
      const catalogue = JSON.parse(readFileSync(output('/models/atlas.json'), 'utf8'));
      mkdirSync(output(modelDir), {recursive: true});
      const raw: string[] = [], compressed: string[] = [];
      for (const chunk of catalogue.chunks) {
        for (const key of ['url', 'gzip']) {
          if (!chunk[key]) continue;
          const original = chunk[key];
          chunk[key] = original.replace('/models', modelDir);
          linkSync(output(original), output(chunk[key]));
        }
        raw.push(chunk.url);
        compressed.push(chunk.gzip || chunk.url);
      }
      const metadata = modelDir + '/atlas.json';
      writeFileSync(output(metadata), JSON.stringify(catalogue));
      const assets = Object.keys(bundle).filter(name => name.startsWith('assets/')).map(name => '/' + name);
      const html = readFileSync(output('/index.html'), 'utf8');
      const shell = ['/','/favicon.svg','/favicon-180.png','/favicon-512.png','/manifest.webmanifest','/ATTRIBUTION.md','/ICON-LICENSE.txt','/LICENSE.txt','/THIRD-PARTY-NOTICES.txt',
        '/fonts/InterVariable-latin.woff2','/fonts/Inter-LICENSE.txt',metadata,
        ...assets.filter(url => html.includes('"' + url + '"'))];
      const hashes = Object.fromEntries([...shell, ...assets, ...raw, ...compressed].map(url =>
        [url, hash(readFileSync(output(url === '/' ? '/index.html' : url)))]));
      const template = readFileSync('build/worker.js', 'utf8');
      const release = hash(template + JSON.stringify(hashes)).slice(0, 24);
      writeFileSync(output('/sw.js'), 'const release = ' + JSON.stringify({release, shell, assets, raw, compressed, hashes}) + ';\n' + template);
    },
  };
}

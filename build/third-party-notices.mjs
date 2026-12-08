// Third-party licence notices shared by the build check, the generator and the validators.
// Every entry is derived from licence files that ship inside the package or artifact itself.
// Nothing is assumed: a bundled package without a declared licence or a licence file fails.
import {existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join, relative, resolve, sep} from 'node:path';

export const NOTICES_FILE = 'public/THIRD-PARTY-NOTICES.txt';
export const NATIVE_INVENTORY = 'build/native-licenses.json';
// Licence and attribution files that must ship in dist, the offline shell and the Android assets.
export const REQUIRED_NOTICES = ['/ATTRIBUTION.md', '/LICENSE.txt', '/THIRD-PARTY-NOTICES.txt', '/ICON-LICENSE.txt', '/fonts/Inter-LICENSE.txt'];
// SHA-256 of the upstream ashemag/human-atlas MIT LICENSE, kept verbatim.
export const UPSTREAM_LICENSE_SHA256 = 'db7a953239922e6e6460885afcbd47834fcb89f069b0b8c30f338cd76b322ded';
const MARKER = sep + 'node_modules' + sep;
const LICENCE_FILE = /^(licen[cs]e|copying|notice)([.-].*)?$/i;

// Bundler helpers injected as virtual modules, mapped to the package that supplies their code.
// Vite 8 delegates the module preload polyfill to Rolldown's built-in plugin.
const VIRTUAL = {
  '\0rolldown/runtime.js': 'rolldown',
  '\0vite/preload-helper.js': 'vite',
  '\0vite/modulepreload-polyfill.js': 'vite',
};
// Vite's LICENSE.md continues with the licences of dependencies bundled into its Node.js
// tooling. Only Vite's own client helpers enter this application, so only its core licence applies.
const EXCERPT = {
  vite: text => {
    const [core] = text.split('\n# Licenses of bundled dependencies');
    if (core === text || !core.includes('MIT License')) throw new Error('Unexpected Vite LICENSE.md layout');
    return core.trimEnd() + '\n';
  },
};

const packageName = dir => {
  const parts = dir.slice(dir.lastIndexOf(MARKER) + MARKER.length).split(sep);
  return parts[0].startsWith('@') ? parts[0] + '/' + parts[1] : parts[0];
};
const packageDir = (root, id) => {
  const at = id.lastIndexOf(MARKER);
  const parts = id.slice(at + MARKER.length).split(sep);
  return id.slice(0, at + MARKER.length) + parts.slice(0, parts[0].startsWith('@') ? 2 : 1).join(sep);
};

/** Resolves the package directories that contribute code to a bundle. */
export function bundledPackages(root, moduleIds) {
  const dirs = new Set();
  const css = [];
  for (const raw of moduleIds) {
    const id = raw.split('?')[0];
    if (id.startsWith('\0')) {
      const name = VIRTUAL[id];
      if (!name) throw new Error('Unattributed virtual module in the bundle: ' + JSON.stringify(id));
      dirs.add(join(root, 'node_modules', name));
    } else if (id.includes(MARKER)) {
      dirs.add(packageDir(root, id));
    } else if (!resolve(id).startsWith(resolve(root) + sep)) {
      throw new Error('Bundled module outside the repository: ' + id);
    } else if (id.endsWith('.css')) {
      css.push(id);
    }
  }
  // Stylesheet imports are resolved by Tailwind's PostCSS plugin rather than the bundler.
  for (const file of css) {
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(/@import\s+['"]([^'"]+)['"]/g)) {
      if (spec.startsWith('.') || spec.startsWith('/')) throw new Error('Relative stylesheet import needs review: ' + spec);
      const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
      dirs.add(join(root, 'node_modules', name));
    }
  }
  return [...dirs].sort((a, b) => packageName(a).localeCompare(packageName(b)));
}

const repositoryUrl = value => {
  const url = value.replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/\.git$/, '');
  return /^(github:)?[\w.-]+\/[\w.-]+$/.test(url) ? 'https://github.com/' + url.replace(/^github:/, '') : url;
};

/** Reads a package's declared licence and its verbatim licence files. */
export function packageRecord(root, dir) {
  const manifestPath = join(dir, 'package.json');
  if (!existsSync(manifestPath)) throw new Error('Missing package.json for ' + relative(root, dir));
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (typeof manifest.license !== 'string' || !manifest.license.trim())
    throw new Error(`${manifest.name}: no SPDX licence declared in package.json`);
  const files = readdirSync(dir).filter(name => LICENCE_FILE.test(name)).sort();
  if (!files.length) throw new Error(`${manifest.name}@${manifest.version}: no licence file in the package`);
  const excerpt = EXCERPT[manifest.name];
  const repository = typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url;
  return {
    name: manifest.name,
    version: manifest.version,
    license: manifest.license,
    repository: repository ? repositoryUrl(repository) : 'repository not stated in package.json',
    texts: files.map(file => {
      const text = readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n');
      return {source: relative(root, join(dir, file)).split(sep).join('/') + (excerpt ? ' (core licence section)' : ''),
        text: excerpt ? excerpt(text) : text};
    }),
  };
}

export function readNativeInventory(root) {
  const inventory = JSON.parse(readFileSync(join(root, NATIVE_INVENTORY), 'utf8'));
  const texts = Object.fromEntries(Object.entries(inventory.licenseTexts).map(([id, file]) =>
    [id, readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n')]));
  for (const module of inventory.modules) {
    if (!module.coordinate || !module.license || !module.declared || !module.licenseSource || !module.url)
      throw new Error('Incomplete native licence entry: ' + JSON.stringify(module));
    if (!texts[module.license]) throw new Error(`${module.coordinate}: no verified text for ${module.license}`);
    if (module.notice) module.noticeText = readFileSync(join(root, module.notice), 'utf8').replace(/\r\n/g, '\n');
  }
  const packages = inventory.npmPackages.map(name => packageRecord(root, join(root, 'node_modules', name)));
  return {...inventory, texts, packages};
}

const rule = '='.repeat(78);
const line = '-'.repeat(78);
export const section = (title, source, text) => `${line}\n${title}\nSource: ${source}\n${line}\n\n${text.trimEnd()}\n`;

/** Renders the complete notices document from verified records. */
export function renderNotices(web, native) {
  const out = [];
  out.push('Human Atlas third-party notices', rule, '',
    'Generated by `node scripts/generate-third-party-notices.mjs` from the licence',
    'files shipped inside each bundled package or native artifact. Every licence',
    'text below is reproduced verbatim. The production build fails when this file',
    'no longer matches the bundled packages. Do not edit it by hand.', '',
    'Human Atlas itself: LICENSE.txt, MIT License, Copyright (c) 2026 ashemag',
    '(upstream https://github.com/ashemag/human-atlas).', '',
    'Also shipped with their own notices:',
    '- ATTRIBUTION.md: BodyParts3D anatomy data (CC BY 4.0) and content sources.',
    '- fonts/Inter-LICENSE.txt: Inter typeface (SIL Open Font License 1.1).',
    '- ICON-LICENSE.txt: Lucide icons (ISC) and Feather-derived icons (MIT).', '');
  out.push('PART 1. Web application code', rule,
    'Bundled into the website, its offline cache and the Android app assets.', '');
  for (const p of web) out.push(`- ${p.name} ${p.version}, ${p.license}, ${p.repository}`);
  out.push('', 'PART 2. Android native libraries', rule,
    'Compiled into the Android app only. ' + native.scope, '');
  for (const p of native.packages) out.push(`- ${p.name} ${p.version} (native code), ${p.license}, ${p.repository}`);
  for (const m of native.modules) out.push(`- ${m.coordinate}, ${m.license} (${m.licenseSource}: ${m.declared}), ${m.url}${m.note ? '. ' + m.note : ''}`);
  out.push('', 'LICENCE TEXTS', rule, '');
  for (const p of web) for (const t of p.texts) out.push(section(`${p.name} ${p.version} (${p.license})`, t.source, t.text));
  for (const p of native.packages) for (const t of p.texts) out.push(section(`${p.name} ${p.version} native Android library (${p.license})`, t.source, t.text));
  for (const [id, text] of Object.entries(native.texts)) {
    const covered = native.modules.filter(m => m.license === id).map(m => m.coordinate);
    if (!covered.length) continue;
    out.push(section(`${id}, covering the Android libraries below`, native.licenseSources[id],
      covered.map(c => '- ' + c).join('\n') + '\n\nNo NOTICE file was found in these archives, and their POM licence entries name no\ncopyright holder. See each project URL above.\n\n' + text));
  }
  for (const m of native.modules.filter(m => m.notice))
    out.push(section(`${m.coordinate} NOTICE`, m.notice, m.noticeText));
  return out.join('\n');
}

/** Vite plugin: fails the build when the notices no longer match the bundled packages. */
export function thirdPartyNotices(root = process.cwd()) {
  return {
    name: 'atlas-third-party-notices',
    apply: 'build',
    generateBundle(_options, bundle) {
      const ids = Object.values(bundle).flatMap(chunk => chunk.type === 'chunk' ? chunk.moduleIds : []);
      const web = bundledPackages(root, ids).map(dir => packageRecord(root, dir));
      const expected = renderNotices(web, readNativeInventory(root));
      const path = join(root, NOTICES_FILE);
      if (process.env.THIRD_PARTY_NOTICES === 'write') { writeFileSync(path, expected); return; }
      if (!existsSync(path) || readFileSync(path, 'utf8') !== expected)
        this.error(`${NOTICES_FILE} does not match the bundled packages. Run node scripts/generate-third-party-notices.mjs and review the diff.`);
    },
  };
}

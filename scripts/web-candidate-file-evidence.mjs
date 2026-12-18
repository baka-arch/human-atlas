// Compare a saved Vercel tree with the exact staging directory. This command reads
// local files only. Its result is evidence for review and never changes a release gate.
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {WebCandidateError} from './web-candidate.mjs';
import {CONFIG_TEXT, inventory} from './web-candidate-package.mjs';
import {compareFiles, flattenFiles} from './web-candidate-vercel-schema.mjs';

export function verifyFileEvidence(body, staged) {
  const localDirs = new Set();
  const local = inventory(staged, {directories: localDirs});
  if (readdirSync(staged).sort().join(',') !== 'config.json,static' || !localDirs.has('static') ||
      !local.some(file => file.path === 'static/index.html') ||
      !readFileSync(join(staged, 'config.json')).equals(Buffer.from(CONFIG_TEXT)))
    throw new WebCandidateError('staging must contain the fixed config.json and static output');

  const remoteDirs = new Set();
  const remote = flattenFiles(body, {prefix: '', directories: remoteDirs});
  const entry = 'static/index.html';
  const prefixes = remote.filter(file => file.path === entry || file.path.endsWith('/' + entry))
    .map(file => file.path.slice(0, -entry.length).replace(/\/$/, ''));
  const matches = [];
  for (const prefix of new Set(prefixes)) {
    const wrapped = path => prefix ? prefix + '/' + path : path;
    const expectedDirs = new Set([...localDirs].map(wrapped));
    for (let wrapper = prefix; wrapper; wrapper = wrapper.includes('/') ? wrapper.slice(0, wrapper.lastIndexOf('/')) : '')
      expectedDirs.add(wrapper);
    if (expectedDirs.size !== remoteDirs.size || [...expectedDirs].some(dir => !remoteDirs.has(dir))) continue;

    // Match expected paths against the entire tree, including config.json and siblings of the wrapper.
    const expected = local.map(file => ({...file, path: wrapped(file.path)}));
    try { compareFiles(remote, expected, {uidIsSha1: false}); } catch (error) {
      if (!(error instanceof WebCandidateError)) throw error;
      continue;
    }
    const hashes = new Map(expected.map(file => [file.path, file.sha1]));
    matches.push({prefix, files: remote.length, uidEqualsSha1: remote.every(file => file.uid === hashes.get(file.path))});
  }
  return {remoteFiles: remote.length, stagedFiles: local.length, matches};
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [tree, staged, ...extra] = process.argv.slice(2);
  if (!tree || !staged || extra.length) {
    console.error('Usage: node scripts/web-candidate-file-evidence.mjs <saved files.json> <staged .vercel/output directory>');
    process.exitCode = 2;
  } else {
    try {
      const result = verifyFileEvidence(JSON.parse(readFileSync(tree, 'utf8')), staged);
      console.log(JSON.stringify(result, null, 2));
      if (result.matches.length !== 1 || !result.matches[0].uidEqualsSha1) process.exitCode = 1;
    } catch {
      console.error('Could not validate the saved file tree or original staged output.');
      process.exitCode = 1;
    }
  }
}

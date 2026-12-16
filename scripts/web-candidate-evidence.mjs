// Sanitizer for Vercel API evidence, step W3 (docs/release/WEB-CANDIDATE-DESIGN.md section 8; RELEASE.md section
// 2a, "Pinning the Vercel API schema"). Reads one JSON response on standard input and prints its shape with every
// value that could identify or unlock anything removed, so the maintainer can share it to pin
// scripts/web-candidate-vercel-schema.mjs. It makes no network request, reads no environment variable or file and
// takes no token: the maintainer's read-only curl call holds the token and pipes only the response body here.
//
//   ... | node scripts/web-candidate-evidence.mjs <label>
//
// Kept: field names (except the keys of maps whose keys can be secrets, such as protectionBypass), types, booleans,
// nulls, short enum-like values of the listed fields, the prefix of identifiers (dpl_, prj_, team_), whether a host
// is a *.vercel.app host, list lengths, and whether the listed count fields are zero (hiddenProductionEnvCount was
// reported only as "a number" on 2026-12-16, which cannot show that it is 0). Removed: every other string, every
// other number, the tail of lists.
import {pathToFileURL} from 'node:url';

// Fields whose short values are documented enumerations (never identifiers or secrets).
const ENUM_FIELDS = new Set(['deploymentType', 'april2026SecurityIncidentMigrationAppliedFrom', 'cve55182MigrationAppliedFrom', 'protectionMode', 'type',
  'target', 'readyState', 'readySubstate', 'state', 'scope', 'action', 'op', 'environment', 'issuerMode', 'framework', 'plan', 'status', 'contentType', 'access']);
// Maps keyed by secrets or foreign identifiers: their keys are replaced.
const MAP_FIELDS = new Set(['protectionBypass', 'projects', 'oidcProviders', 'rulesets', 'customAllow']);
// Counts that the preflight requires to be zero: printed as 0 or "<nonzero number>", never the value.
const ZERO_FIELDS = new Set(['hiddenProductionEnvCount']);
const MAX_ITEMS = 3;
const MAX_DEPTH = 12;

// A field name such as enableVercelCiSameRepository or deployment_type, not an identifier or random secret: camelCase
// or snake_case words, at most 48 characters and at most two digits.
const wordKey = key => key.length <= 48 && (key.match(/[0-9]/g) || []).length <= 2 &&
  (/^[a-z][a-z0-9]*([A-Z][a-z0-9]+)*$/.test(key) || /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/.test(key));

export function sanitize(value, field = '', depth = 0) {
  if (depth > MAX_DEPTH) return '<deeper>';
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return ZERO_FIELDS.has(field) ? (value === 0 ? 0 : '<nonzero number>') : '<number>';
  if (typeof value === 'string') {
    if (ENUM_FIELDS.has(field) && /^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(value)) return value;
    const prefix = value.match(/^(dpl|prj|team|icfg|env|user)_/);
    if (prefix) return `<${prefix[1]}_ id>`;
    if (/^(https:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)*\.vercel\.app\/?$/.test(value)) return '<*.vercel.app host>';
    if (/^https:\/\/vercel\.com\//.test(value)) return '<https://vercel.com/ URL>';
    return `<string ${value.length}>`;
  }
  if (Array.isArray(value)) {
    const items = value.slice(0, MAX_ITEMS).map(item => sanitize(item, field, depth + 1));
    if (value.length > MAX_ITEMS) items.push(`<${value.length - MAX_ITEMS} more>`);
    return items;
  }
  if (typeof value === 'object') {
    const out = {};
    let index = 0;
    for (const [key, item] of Object.entries(value)) {
      const safeKey = !MAP_FIELDS.has(field) && wordKey(key) ? key : `<key ${++index}>`;
      out[safeKey] = sanitize(item, safeKey.startsWith('<key') ? '' : key, depth + 1);
    }
    return out;
  }
  return `<${typeof value}>`;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const label = process.argv[2] || '';
  if (process.argv.length !== 3 || !/^[a-z-]{2,20}$/.test(label)) {
    console.error('Usage: <read-only curl command> | node scripts/web-candidate-evidence.mjs <label>');
    process.exit(2);
  }
  const chunks = [];
  process.stdin.on('data', chunk => chunks.push(chunk));
  process.stdin.on('end', () => {
    let data;
    // Never echo the input, even when it is not JSON (it could be an error page or a token).
    try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { console.error(`${label}: the input is not JSON (${Buffer.concat(chunks).length} bytes); nothing printed`); process.exit(1); }
    console.log(JSON.stringify({evidence: label, sanitizedBy: 'scripts/web-candidate-evidence.mjs', shape: sanitize(data)}, null, 2));
  });
}

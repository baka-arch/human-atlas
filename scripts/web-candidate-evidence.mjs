// Sanitizer for Vercel API evidence, step W3 (docs/release/WEB-CANDIDATE-DESIGN.md section 8; RELEASE.md section
// 2a, "Pinning the Vercel API schema"). Reads one JSON response on standard input and prints its shape with every
// value that could identify or unlock anything removed, so the maintainer can share it to pin
// scripts/web-candidate-vercel-schema.mjs. It makes no network request, reads no environment variable or file and
// takes no token: the maintainer's read-only curl call holds the token and pipes only the response body here.
//
//   ... | node scripts/web-candidate-evidence.mjs <label> [--expect projectId=prj_... --expect teamId=team_... --expect host=<host>
//                                                          --expect firewallProjectKey=prj_...#<suffix> (firewall only)]
//
// Kept: field names (except the keys of maps whose keys can be secrets, such as protectionBypass), types, booleans,
// nulls, short enum-like values of the listed fields, the prefix of identifiers (dpl_, prj_, team_), whether a host
// is a *.vercel.app host, list lengths, and whether the listed count fields are zero (hiddenProductionEnvCount was
// reported only as "a number" on 2026-12-16, which cannot show that it is 0). Removed: every other string, every
// other number, the tail of lists.
import {pathToFileURL} from 'node:url';
import {firewallProjectKeyMatches, firewallProjectKeyProblem} from './web-candidate-identity.mjs';

// Fields whose short values are documented enumerations (never identifiers or secrets).
const ENUM_FIELDS = new Set(['deploymentType', 'april2026SecurityIncidentMigrationAppliedFrom', 'cve55182MigrationAppliedFrom', 'protectionMode', 'type',
  'target', 'readyState', 'readySubstate', 'state', 'scope', 'action', 'op', 'environment', 'issuerMode', 'framework', 'plan', 'status', 'contentType', 'access']);
// Maps keyed by secrets or foreign identifiers: their keys are replaced.
const MAP_FIELDS = new Set(['protectionBypass', 'projects', 'oidcProviders', 'rulesets', 'customAllow']);
// Counts that the preflight requires to be zero: printed as 0 or "<nonzero number>", never the value.
const ZERO_FIELDS = new Set(['hiddenProductionEnvCount']);
// Documented field names that the word-key rule below would redact (more than two digits, or consecutive capitals).
// On 2026-12-16 the project response showed one top-level key as "<key 1>": the only documented project fields that
// the rule redacts are appliedCve55182Migration and gitLFS (and, inside ssoProtection,
// april2026SecurityIncidentMigrationAppliedFrom and cve55182MigrationAppliedFrom). Listing the exact documented
// names keeps them readable; any other non-word key is still redacted, and the schema validators still reject every
// key outside their documented sets (an unknown key is never accepted because it was printed). Keys of the
// MAP_FIELDS maps are always replaced, even if one equals a name here.
export const DOCUMENTED_KEYS = new Set(['appliedCve55182Migration', 'gitLFS', 'april2026SecurityIncidentMigrationAppliedFrom', 'cve55182MigrationAppliedFrom']);
const MAX_ITEMS = 3;
const MAX_DEPTH = 12;

// A field name such as enableVercelCiSameRepository or deployment_type, not an identifier or random secret: camelCase
// or snake_case words, at most 48 characters and at most two digits.
export const wordKey = key => key.length <= 48 && (key.match(/[0-9]/g) || []).length <= 2 &&
  (/^[a-z][a-z0-9]*([A-Z][a-z0-9]+)*$/.test(key) || /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/.test(key));

export function sanitize(value, field = '', depth = 0) {
  if (depth > MAX_DEPTH) return '<deeper>';
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return ZERO_FIELDS.has(field) ? (value === 0 ? 0 : '<nonzero number>') : '<number>';
  if (typeof value === 'string') {
    if (ENUM_FIELDS.has(field) && /^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(value)) return value;
    // The composite firewall projectKey (observed 2026-12-16): its format is kept, its id and suffix are not.
    if (/^prj_[A-Za-z0-9]{1,64}#[A-Za-z]{6}$/.test(value)) return '<prj_ id>#<6 letters>';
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
      const safeKey = !MAP_FIELDS.has(field) && (wordKey(key) || DOCUMENTED_KEYS.has(key)) ? key : `<key ${++index}>`;
      out[safeKey] = sanitize(item, safeKey.startsWith('<key') ? '' : key, depth + 1);
    }
    return out;
  }
  return `<${typeof value}>`;
}

// Local match check (no value printed). The sanitized shape cannot show that a redacted id or host is the configured
// one, so the maintainer may pass the expected values as arguments; the output then adds `matches`, booleans only:
// project id and owning team (project), every domain's project and the exact host set (domains), the firewall
// projectKey and owner and the exact set of hosts its active Deny rules match (firewall), every listed deployment's project and owner
// (deployments). Comparison is exact (case-sensitive, no trailing dot); the values are never echoed. The firewall
// projectKey is checked with the shared validator (scripts/web-candidate-identity.mjs): `projectId` is true only for
// the exact projectId, one "#" and six ASCII letters, and `firewallProjectKey` only when the whole key also equals the
// expected composite key (the one to pin in target.json), whose suffix meaning is undocumented.
const EXPECT = {projectId: /^prj_[A-Za-z0-9]{1,64}$/, teamId: /^team_[A-Za-z0-9]{1,64}$/,
  host: /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/,
  firewallProjectKey: /^prj_[A-Za-z0-9]{1,64}#[A-Za-z]{6}$/};
const NEEDS = {project: ['projectId', 'teamId'], domains: ['projectId', 'host'], firewall: ['projectId', 'teamId', 'host', 'firewallProjectKey'], deployments: ['projectId', 'teamId']};
const sameSet = (a, b) => JSON.stringify([...new Set(a)].sort()) === JSON.stringify([...new Set(b)].sort());
const list = value => Array.isArray(value) ? value : [];
const obj = value => value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};

export function parseExpect(label, args) {
  const expect = {projectId: null, teamId: null, hosts: [], firewallProjectKey: null};
  if (!args.length) return null;
  if (!NEEDS[label]) throw new Error(`--expect is not used for ${label}`);
  for (let i = 0; i < args.length; i += 2) {
    const match = args[i] === '--expect' && typeof args[i + 1] === 'string' ? args[i + 1].match(/^(projectId|teamId|host|firewallProjectKey)=(.*)$/) : null;
    if (!match) throw new Error('arguments after the label must be --expect projectId=..., --expect teamId=..., --expect host=... or --expect firewallProjectKey=...');
    const [, key, value] = match;
    if (!NEEDS[label].includes(key)) throw new Error(`--expect ${key} is not used for ${label}`);
    if (!EXPECT[key].test(value)) throw new Error(`--expect ${key} is not a valid ${key === 'host' ? 'lower-case host name' : key === 'firewallProjectKey' ? 'prj_ id, "#" and six letters' : key}`);
    if (key === 'host') expect.hosts.push(value);
    else if (expect[key] !== null) throw new Error(`--expect ${key} given twice`);
    else expect[key] = value;
  }
  for (const key of NEEDS[label]) if (key === 'host' ? !expect.hosts.length : expect[key] === null) throw new Error(`${label} needs --expect ${key}=...`);
  if (expect.firewallProjectKey !== null && firewallProjectKeyProblem(expect.firewallProjectKey, expect.projectId))
    throw new Error('--expect firewallProjectKey must be the expected projectId, "#" and six letters');
  return expect;
}

export function matches(label, data, {projectId, teamId, hosts, firewallProjectKey = null}) {
  const body = obj(data);
  if (label === 'project') return {projectId: body.id === projectId, teamId: body.accountId === teamId};
  if (label === 'domains') {
    const domains = list(body.domains).map(obj);
    return {projectId: domains.length > 0 && domains.every(domain => domain.projectId === projectId), hosts: sameSet(domains.map(domain => domain.name), hosts)};
  }
  if (label === 'firewall') {
    const active = obj(body.active);
    const denied = [];
    for (const rule of list(active.rules).map(obj)) {
      if (rule.active !== true || obj(obj(rule.action).mitigate).action !== 'deny') continue;
      for (const group of list(rule.conditionGroup).map(obj)) for (const condition of list(group.conditions).map(obj))
        if (condition.type === 'host') denied.push(...(Array.isArray(condition.value) ? condition.value : [condition.value]).filter(value => typeof value === 'string'));
    }
    return {projectId: firewallProjectKeyProblem(active.projectKey, projectId) === null,
      firewallProjectKey: firewallProjectKeyMatches(active.projectKey, {projectId, firewallProjectKey}), teamId: active.ownerId === teamId, hosts: sameSet(denied, hosts)};
  }
  const items = list(body.deployments).map(obj);
  return {projectId: items.every(item => item.projectId === projectId), teamId: items.every(item => (item.ownerId === undefined || item.ownerId === teamId) && (obj(item.team).id === undefined || obj(item.team).id === teamId))};
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const label = process.argv[2] || '';
  let expect = null;
  try {
    if (process.argv.length < 3 || !/^[a-z-]{2,20}$/.test(label)) throw new Error('missing label');
    expect = parseExpect(label, process.argv.slice(3));
  } catch (error) {
    console.error(`${error.message}\nUsage: <read-only curl command> | node scripts/web-candidate-evidence.mjs <label> [--expect projectId=prj_... --expect teamId=team_... --expect host=<host> ... --expect firewallProjectKey=prj_...#<suffix>]`);
    process.exit(2);
  }
  const chunks = [];
  process.stdin.on('data', chunk => chunks.push(chunk));
  process.stdin.on('end', () => {
    let data;
    // Never echo the input, even when it is not JSON (it could be an error page or a token).
    try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { console.error(`${label}: the input is not JSON (${Buffer.concat(chunks).length} bytes); nothing printed`); process.exit(1); }
    const out = {evidence: label, sanitizedBy: 'scripts/web-candidate-evidence.mjs', shape: sanitize(data)};
    if (expect) out.matches = matches(label, data, expect);
    console.log(JSON.stringify(out, null, 2));
  });
}

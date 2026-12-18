// Private web candidate deployment tooling, step W3 (docs/release/WEB-CANDIDATE-DESIGN.md sections 6 to 12;
// RELEASE.md section 2a, step 4). Run through scripts/web-candidate.mjs on BAKA, by the maintainer only:
//
//   preflight          read-only, fail-closed check of the Vercel project's protection settings (section 8)
//   anchor             create the benign production anchor (fixed placeholder, no application content; section 6.4)
//   sentinel           deploy the W2 random-byte shape copy as a protected preview: upload-size rehearsal,
//                      postflight, anonymous sweep, API exposure checks; deleted at once on any failure (section 7)
//   sentinel-confirm   positive control: the maintainer types the nonce seen in the dedicated browser profile; the
//                      sentinel is then deleted and the deletion verified
//   deploy             the approved, packaged commit as a protected preview: fresh check-package, approval and
//                      preflight immediately before, typed SHA confirmation, postflight, sweep; deleted on failure
//   postflight         re-check the live candidate (settings, identity, aliases, environment, files, sweep);
//                      deleted on failure
//   delete             delete the live candidate or sentinel and verify the deletion (section 11)
//   audit              list every deployment of the project and flag overdue, unknown or production ones
//   device-cleanup     record the dedicated browser-profile cleanup of one device (section 12)
//
// Trust and safety rules:
// - Nothing runs until the Vercel response schema is pinned from real, sanitized, read-only responses of this
//   project (scripts/web-candidate-vercel-schema.mjs, EVIDENCE). The documented shape alone is not enough.
// - The API client talks only to https://api.vercel.com, sends only GET requests to a fixed list of read endpoints
//   and DELETE to /v13/deployments/<id>; it never changes a project setting, alias, domain or protection option,
//   never creates a bypass, Shareable Link or token, never promotes. Deployments are created only by the pinned
//   Vercel CLI with a fixed argument list: previews with --environment preview, the anchor alone with --prod.
// - The token comes only from VERCEL_TOKEN in the maintainer's shell on BAKA (short-lived, never in Git, CI or an
//   agent session). It grants nothing by itself: every gate (approval on main, package re-derivation, preflight,
//   typed confirmation) still applies. It is never printed or written: every recorded output is redacted.
// - The project id and production hostnames come from the untracked file .web-candidate/vercel/target.json on
//   BAKA and must match what the API returns. Records stay in .web-candidate/vercel/ (never in Git).
// - Forbidden, never used: the automation bypass secret, `vercel curl`, `vercel deploy --verify` (it creates a
//   bypass secret), Shareable Links, the Vercel MCP access tools, promotion, redeploy and agent-browser sign-ins.
import {spawnSync} from 'node:child_process';
import {createHash, randomBytes} from 'node:crypto';
import https from 'node:https';
import {appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import readline from 'node:readline';
import {stripVTControlCharacters} from 'node:util';
import {STATE, WebCandidateError, repositoryRoot, verify} from './web-candidate.mjs';
import {CONFIG_TEXT, MANIFEST, OUTPUT_DIR, SENTINEL_OUTPUT_DIR, SENTINEL_RECORD, checkPackage, checkSentinel, checkStaged, inventory} from './web-candidate-package.mjs';
import {formatFindings, httpRequest, loginRedirectProblem, parseOrigins, sweep} from './web-candidate-sweep.mjs';
import {firewallProjectKeyProblem} from './web-candidate-identity.mjs';
import {CLI_VERSION, EVIDENCE, HOST, checkAliases, checkDeleted, checkDeployment, checkDeploymentList, checkDomains, checkEnvs, checkFirewall,
  checkProject, compareFiles, flattenFiles, requireEvidence} from './web-candidate-vercel-schema.mjs';

const fail = message => { throw new WebCandidateError(message); };
const sha = (algorithm, data) => createHash(algorithm).update(data).digest('hex');

export const W3_STATE = STATE + '/vercel';
export const TARGET_CONFIG = W3_STATE + '/target.json';
export const ANCHOR_OUTPUT = W3_STATE + '/anchor/.vercel/output';
export const ANCHOR_RECORD = W3_STATE + '/anchor.json';
export const SENTINEL_DEPLOYMENT = W3_STATE + '/sentinel-deployment.json';
export const PREFLIGHT_RECORD = W3_STATE + '/preflight.json';
export const AUDIT_LOG = W3_STATE + '/audit-log.jsonl';
export const INCIDENT_DIR = W3_STATE + '/incidents';
export const incidentPath = id => `${INCIDENT_DIR}/${id}.json`;
export const deploymentRecordPath = commit => `${W3_STATE}/deployment-${commit.slice(0, 12)}.json`;
export const API_ORIGIN = 'https://api.vercel.com';
export const FRESHNESS_MS = 2 * 3600e3;
export const DEPLOY_COMMANDS = ['preflight', 'anchor', 'sentinel', 'sentinel-confirm', 'deploy', 'postflight', 'delete', 'audit', 'device-cleanup'];
const DEPLOYMENT_ID = /^dpl_[A-Za-z0-9]{6,64}$/;
const VERCEL_APP_URL = /^https:\/\/([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.vercel\.app)$/;

// ---- Anchor placeholder (fixed bytes, pinned hash) ----------------------------------------------------------------

// The anchor says nothing about the app: one page and the sentinel paths of design section 7, fixed text only.
// ANCHOR_SHA256 pins the exact file set; scripts/test-web-candidate-deploy.mjs asserts it.
const ANCHOR_PAGE = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow">' +
  '<title>Not available</title></head><body><p>Nothing is published at this address.</p></body></html>\n';
export const ANCHOR_FILES = Object.freeze({
  'index.html': ANCHOR_PAGE,
  'sw.js': '// Nothing is published at this address.\n',
  'manifest.webmanifest': '{}\n',
  'x.map': '{}\n',
  'assets/x.js': '// Nothing is published at this address.\n',
  'models/x.bin': 'not available\n',
  'models/x.bin.gz': 'not available\n',
});
export const anchorDigest = () => sha('sha256', JSON.stringify(Object.entries(ANCHOR_FILES).sort()) + CONFIG_TEXT);
export const ANCHOR_SHA256 = '33324c48d85e7429b30d2efbbfabc18e0f6189add5a969bd047495cc6fd9767a';
export const ANCHOR_ID = () => anchorDigest().slice(0, 12);

function stageAnchor(root) {
  if (anchorDigest() !== ANCHOR_SHA256) fail('the anchor placeholder differs from its pinned hash');
  const output = join(root, ANCHOR_OUTPUT);
  rmSync(dirname(dirname(output)), {recursive: true, force: true});
  for (const [path, text] of Object.entries(ANCHOR_FILES)) {
    mkdirSync(dirname(join(output, 'static', path)), {recursive: true});
    writeFileSync(join(output, 'static', path), text);
  }
  writeFileSync(join(output, 'config.json'), CONFIG_TEXT);
  return inventory(join(output, 'static'));
}

// ---- Local state ------------------------------------------------------------------------------------------------

const readJson = (path, what) => {
  if (!existsSync(path)) fail(`${what} is missing`);
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { fail(`${what} is not valid JSON`); }
};
const writeJson = (path, data) => { mkdirSync(dirname(path), {recursive: true}); writeFileSync(path, JSON.stringify(data, null, 2) + '\n'); };
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// .web-candidate/vercel/target.json, written by the maintainer on BAKA (never committed):
//   {"schema": "atlas-web-candidate-target/1", "projectId": "<id>", "teamId": null, "productionHostnames": ["<host>", ...],
//    "firewallProjectKey": "<id>#<six letters>"}
// firewallProjectKey is the exact projectKey of the project's active firewall configuration as observed on BAKA (its
// suffix meaning is not documented by Vercel, so it is pinned, never derived). It may be absent so that delete and
// device-cleanup still run; preflight (so audit and every upload) refuses until it is pinned. If present it must be the
// exact projectId, one "#" and six ASCII letters (scripts/web-candidate-identity.mjs).
export function loadTarget(root) {
  const target = readJson(join(root, TARGET_CONFIG), `${TARGET_CONFIG} (the Vercel project id and production hostnames, see RELEASE.md section 2a)`);
  const keys = isObject(target) ? Object.keys(target).sort().join(',') : '';
  if (keys !== 'productionHostnames,projectId,schema,teamId' && keys !== 'firewallProjectKey,productionHostnames,projectId,schema,teamId')
    fail(`${TARGET_CONFIG} must have exactly schema, projectId, teamId and productionHostnames, and optionally firewallProjectKey`);
  if (target.schema !== 'atlas-web-candidate-target/1') fail(`${TARGET_CONFIG} has an unknown schema`);
  if (typeof target.projectId !== 'string' || !/^[A-Za-z0-9_-]{4,64}$/.test(target.projectId)) fail(`${TARGET_CONFIG}: projectId is malformed`);
  if (target.teamId !== null && (typeof target.teamId !== 'string' || !/^[A-Za-z0-9_-]{4,64}$/.test(target.teamId))) fail(`${TARGET_CONFIG}: teamId must be null or an id`);
  const hosts = target.productionHostnames;
  if (!Array.isArray(hosts) || !hosts.length || hosts.length > 8 || hosts.some(host => typeof host !== 'string' || !HOST.test(host)) || new Set(hosts).size !== hosts.length)
    fail(`${TARGET_CONFIG}: productionHostnames must list 1 to 8 distinct host names`);
  if (target.firewallProjectKey !== undefined) {
    const problem = firewallProjectKeyProblem(target.firewallProjectKey, target.projectId);
    if (problem) fail(`${TARGET_CONFIG}: firewallProjectKey must be the exact projectId, "#" and six letters (${problem})`);
  } else target.firewallProjectKey = null;
  return target;
}

export function readToken(env) {
  const token = env.VERCEL_TOKEN;
  if (typeof token !== 'string' || !/^[\x21-\x7e]{16,512}$/.test(token)) fail('set VERCEL_TOKEN in this shell to a short-lived Vercel token (BAKA only; never in Git, CI or an agent session)');
  return token;
}

// Every text that leaves this module (messages, records, the audit log) passes through redact.
export const redactor = secrets => text => secrets.filter(Boolean).reduce((out, secret) => out.split(secret).join('<redacted>'), String(text));

function audit(root, entry, redact) {
  mkdirSync(join(root, W3_STATE), {recursive: true});
  appendFileSync(join(root, AUDIT_LOG), redact(JSON.stringify({at: new Date().toISOString(), ...entry})) + '\n');
}

// ---- API client (GET read endpoints, DELETE one deployment) -----------------------------------------------------

const READ_PATHS = [/^\/v9\/projects\/[A-Za-z0-9_-]+$/, /^\/v10\/projects\/[A-Za-z0-9_-]+\/env$/, /^\/v9\/projects\/[A-Za-z0-9_-]+\/domains$/,
  /^\/v1\/security\/firewall\/config$/, /^\/v7\/deployments$/, /^\/v13\/deployments\/(dpl_[A-Za-z0-9]+|[a-z0-9-]+\.vercel\.app)$/,
  /^\/v6\/deployments\/dpl_[A-Za-z0-9]+\/files$/, /^\/v2\/deployments\/dpl_[A-Za-z0-9]+\/aliases$/];
const DELETE_PATH = /^\/v13\/deployments\/dpl_[A-Za-z0-9]+$/;

export function httpsTransport({method, url, headers, timeout = 30000, maxBytes = 32 << 20}) {
  return new Promise(resolve => {
    const request = https.request(url, {method, headers, agent: false, timeout}, response => {
      const chunks = [];
      let size = 0;
      response.on('data', chunk => { size += chunk.length; if (size > maxBytes) response.destroy(new Error('response too large')); else chunks.push(chunk); });
      response.on('end', () => resolve({status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks)}));
      response.on('error', error => resolve({error: error.message}));
    });
    request.on('timeout', () => request.destroy(new Error('timeout')));
    request.on('error', error => resolve({error: error.message}));
    request.end();
  });
}

export function createApi({token, teamId = null, transport = httpsTransport}) {
  return async function api(method, path, {query = {}, accept = [200]} = {}) {
    if (method === 'GET' ? !READ_PATHS.some(pattern => pattern.test(path)) : !(method === 'DELETE' && DELETE_PATH.test(path)))
      fail(`refusing ${method} ${path}: not one of the read endpoints or the deployment deletion this tool may use`);
    const url = new URL(API_ORIGIN + path);
    for (const [key, value] of Object.entries({...query, ...(teamId ? {teamId} : {})})) url.searchParams.set(key, String(value));
    const response = await transport({method, url: url.href, headers: {Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'atlas-web-candidate/3'}});
    if (response.error) fail(`Vercel API ${method} ${path} failed: ${response.error}`);
    if (!accept.includes(response.status)) fail(`Vercel API ${method} ${path} returned ${response.status}${response.status === 401 || response.status === 403 ? ' (token missing, expired or without access)' : ''}; nothing is assumed from an error`);
    if (response.status !== 200) return {status: response.status, json: null};
    let json;
    try { json = JSON.parse(Buffer.from(response.body).toString('utf8')); } catch { fail(`Vercel API ${method} ${path} returned a body that is not JSON`); }
    return {status: 200, json};
  };
}

// ---- Vercel CLI (pinned version, fixed arguments) ---------------------------------------------------------------

const FORBIDDEN_FLAGS = ['--verify', '--verify-path', '--env', '--build-env', '--create-if-missing', '--temporary', '--delete-project-after', '--force',
  '--with-cache', '--archive', '--regions', '--logs', '--guidance', '--skip-domain', '--no-wait', '--yes', '-y', '-A', '--local-config', '-Q', '--global-config', '--cwd', '--turbo'];

export function deployArgs(kind, {dir, projectId, teamId, meta}) {
  if (!['anchor', 'sentinel', 'candidate'].includes(kind)) fail('unknown deployment kind');
  const args = ['deploy', dir, '--prebuilt', ...(kind === 'anchor' ? ['--prod'] : ['--environment', 'preview']), '--project', projectId,
    ...Object.entries(meta).flatMap(([key, value]) => ['--meta', `${key}=${value}`]), '--non-interactive', ...(teamId ? ['--scope', teamId] : [])];
  assertArgs(kind, args);
  return args;
}
export function assertArgs(kind, args) {
  if (args[0] !== 'deploy' || !args.includes('--prebuilt') || !args.includes('--non-interactive')) fail('the CLI call must be a non-interactive prebuilt deploy');
  if (args.some(arg => FORBIDDEN_FLAGS.includes(arg.split('=')[0]))) fail('the CLI call contains a forbidden option');
  const production = args.includes('--prod') || args.some((arg, i) => arg.startsWith('--environment=') || (arg === '--environment' && args[i + 1] !== 'preview'));
  if (kind === 'anchor' ? !production || args.includes('--environment') : production || !args.includes('--environment')) fail(`a ${kind} deployment must target ${kind === 'anchor' ? 'production' : 'preview'} only`);
  if (args.includes('--token') || args.some(arg => arg.startsWith('--token='))) fail('the token is added by the runner only');
}

// CLI 69.2.0 can print progress rows in place of a bare stdout URL. Accept only its named
// deployment rows or a bare stdout URL. Dashboard and alias rows do not identify an upload.
function deploymentUrl(kind, result, productionHostnames = []) {
  const expected = kind === 'anchor' ? 'Production' : 'Preview';
  const urls = new Set();
  const aliases = new Set(productionHostnames.map(host => 'https://' + host));
  let malformed = false;
  for (const [allowBare, stream] of [[true, result.stdout], [false, result.stderr]]) {
    for (const raw of stripVTControlCharacters(stream).split(/[\r\n]+/)) {
      const line = raw.trim();
      const row = /^(?:▲[ \t]+)?(Production|Preview|Aliased)(?::[ \t]*|[ \t]{2,}|$)(.*)$/.exec(line);
      if (row?.[1] === 'Aliased') {
        aliases.add(row[2]);
        continue;
      }
      const value = row ? row[2] : allowBare && /^https?:/.test(line) ? line : null;
      if (value === null) continue;
      if ((row && row[1] !== expected) || !VERCEL_APP_URL.test(value)) malformed = true;
      else urls.add(value);
    }
  }
  const [url] = urls;
  let outputProblem = null;
  if (malformed) outputProblem = 'a deployment row is malformed or names the wrong target';
  else if (urls.size > 1) outputProblem = 'deployment URLs disagree';
  else if (aliases.has(url)) outputProblem = 'the reported deployment URL is an alias';
  return {urls: urls.size, url: result.status === 0 && !result.signal && !result.error && !outputProblem && urls.size === 1 ? url : null, outputProblem};
}

// The pinned CLI calls git rev-parse in the deployment directory to collect metadata even
// for a disconnected project. GIT_DIR explicitly disables discovery by pointing Git to
// a checked, nonexistent path outside the upload output. The caller's env stays isolated.
export function createCli({token, cliPath = 'vercel', spawn = spawnSync, env = process.env, timeout = 30 * 60e3}) {
  const redact = redactor([token]);
  const run = (args, cwd) => {
    const gitDir = resolve(cwd, '.vercel', 'atlas-git-disabled');
    if (lstatSync(gitDir, {throwIfNoEntry: false})) fail('the reserved path for disabling Git discovery already exists');
    const result = spawn(cliPath, [...args, '--token', token], {cwd, encoding: 'utf8', timeout, maxBuffer: 16 << 20,
      env: {PATH: env.PATH || '', HOME: env.HOME || '', GIT_DIR: gitDir}});
    return {status: result.status, signal: result.signal || null, stdout: redact(result.stdout || ''), stderr: redact(result.stderr || ''), error: result.error ? redact(result.error.message) : null};
  };
  return {
    version() {
      const result = spawn(cliPath, ['--version'], {encoding: 'utf8', timeout: 60e3, env: {PATH: env.PATH || '', HOME: env.HOME || ''}});
      const text = `${result.stdout || ''} ${result.stderr || ''}`;
      if (result.status !== 0 || !new RegExp(`(^|[^0-9.])${CLI_VERSION.replace(/\./g, '\\.')}([^0-9.]|$)`).test(text))
        fail(`the Vercel CLI must be version ${CLI_VERSION} (pinned; its options and output were reviewed for that version)`);
      return CLI_VERSION;
    },
    deploy(kind, options, cwd) {
      const args = deployArgs(kind, options);
      const result = run(args, cwd);
      return {...result, args, ...deploymentUrl(kind, result, options.productionHostnames)};
    },
  };
}

// ---- Prompts ----------------------------------------------------------------------------------------------------

export async function terminalPrompt(question) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) fail('this step needs the maintainer at an interactive terminal');
  const rl = readline.createInterface({input: process.stdin, output: process.stdout});
  try { return await new Promise(resolve => rl.question(question, answer => resolve(answer.trim()))); } finally { rl.close(); }
}
async function confirm(prompt, question, expected, what) {
  const answer = await prompt(question);
  if (answer !== expected) fail(`${what} was not confirmed; nothing was deployed or changed`);
}

// ---- Context ----------------------------------------------------------------------------------------------------

// deps (tests inject all of these; the command line uses the defaults): transport, cli, prompt, request (sweep
// HTTP), clock, schema, packageCheck, verifyApproval.
function context(root, env, deps) {
  const target = loadTarget(root);
  const token = deps.token ?? readToken(env);
  const redact = redactor([token]);
  return {
    root, env, target, redact,
    schema: deps.schema || EVIDENCE,
    api: createApi({token, teamId: target.teamId, transport: deps.transport}),
    cli: deps.cli || createCli({token, env}),
    prompt: deps.prompt || terminalPrompt,
    request: deps.request || httpRequest,
    clock: deps.clock || Date.now,
    packageCheck: deps.packageCheck || checkPackage,
    verifyApproval: deps.verifyApproval || verify,
    log: deps.log || (text => console.log(text)),
  };
}

// ---- Preflight ----------------------------------------------------------------------------------------------------

async function listDeployments(ctx) {
  const all = [];
  let until = null;
  for (let page = 0; page < 20; page++) {
    const {json} = await ctx.api('GET', '/v7/deployments', {query: {projectId: ctx.target.projectId, limit: 100, ...(until ? {until} : {})}});
    const items = checkDeploymentList(json, {projectId: ctx.target.projectId, teamId: ctx.target.teamId});
    const more = items.find(item => item.more !== undefined);
    all.push(...items.filter(item => item.more === undefined));
    if (!more) return all;
    until = more.more;
  }
  fail('the project has more than 2,000 deployments; review it in the dashboard');
}

// `confirmed`: dashboard confirmations from an earlier preflight of the same run, reused only on the same UTC day.
export async function preflight(ctx, {record = true, confirmed = []} = {}) {
  requireEvidence('settings', ctx.schema);
  const {projectId, productionHostnames} = ctx.target;
  const project = checkProject((await ctx.api('GET', `/v9/projects/${projectId}`)).json, {projectId, teamId: ctx.target.teamId});
  checkEnvs((await ctx.api('GET', `/v10/projects/${projectId}/env`)).json);
  const domains = checkDomains((await ctx.api('GET', `/v9/projects/${projectId}/domains`)).json, {projectId, productionHostnames});
  const firewall = checkFirewall((await ctx.api('GET', '/v1/security/firewall/config', {query: {projectId}})).json, {projectId, firewallProjectKey: ctx.target.firewallProjectKey, productionHostnames, teamId: ctx.target.teamId});
  const deployments = await listDeployments(ctx);
  const confirmations = [];
  // Fixed confirmations (no endpoint returns the setting) plus one for every protection field this response omitted.
  for (const setting of [...(ctx.schema.dashboardConfirmations || []), ...project.unreported]) {
    const today = new Date(ctx.clock()).toISOString().slice(0, 10);
    if (confirmed.some(item => item.setting === setting && item.on === today)) { confirmations.push({setting, on: today}); continue; }
    await confirm(ctx.prompt, `Dashboard check "${setting}": type "confirmed ${today}" if the dashboard shows it as required: `, `confirmed ${today}`, `the dashboard setting ${setting}`);
    confirmations.push({setting, on: today});
  }
  const result = {schema: 'atlas-web-candidate-preflight/1', at: new Date(ctx.clock()).toISOString(), evidence: ctx.schema.settings.status,
    ...project.snapshot, ...domains, ...firewall, deployments: deployments.length, liveDeployments: deployments.filter(item => item.readyState !== 'DELETED').length,
    dashboardConfirmations: confirmations, passed: true};
  if (record) writeJson(join(ctx.root, PREFLIGHT_RECORD), result);
  return {result, production: project.production, deployments};
}

// The anchor must be the current production deployment, with its metadata, and its own sweep must have passed.
function requireAnchor(ctx, pre) {
  const anchor = readJson(join(ctx.root, ANCHOR_RECORD), 'the anchor record (run anchor first)');
  if (anchor.projectId !== ctx.target.projectId || anchor.anchorId !== ANCHOR_ID()) fail('the anchor record is for another project or placeholder');
  if (anchor.status !== 'current') fail(`the anchor is not verified (status ${String(anchor.status)}); run anchor again`);
  if (!pre.production || pre.production.id !== anchor.deploymentId || pre.production.meta.atlasAnchor !== ANCHOR_ID() || pre.production.readyState !== 'READY')
    fail('the production anchor is no longer the current production deployment; stop and review the project (design section 6, step 4)');
  if (!pre.deployments.length) fail('the project has no deployments, so its next deployment would be production; create the anchor first');
  return anchor;
}

// ---- Postflight, exposure checks and deletion --------------------------------------------------------------------

async function inspect(ctx, id, {kind, meta, host}) {
  const groupStatus = ctx.schema.deployment.status;
  if (kind === 'candidate') requireEvidence('deployment', ctx.schema);
  const {json} = await ctx.api('GET', `/v13/deployments/${id}`);
  const deployment = checkDeployment(json, {projectId: ctx.target.projectId, kind, meta, productionHostnames: ctx.target.productionHostnames});
  if (!DEPLOYMENT_ID.test(deployment.id)) fail('the deployment id is malformed');
  if (deployment.id !== id || (host !== undefined && deployment.url !== host)) fail('the deployment details do not match the resolved id and hostname');
  const aliases = checkAliases((await ctx.api('GET', `/v2/deployments/${deployment.id}/aliases`)).json);
  for (const alias of aliases)
    if (!deployment.hosts.includes(alias) && !(kind === 'anchor' && ctx.target.productionHostnames.includes(alias))) fail(`the deployment has an alias ${alias} that its record does not list`);
  return {...deployment, evidence: groupStatus};
}

async function checkFilesOf(ctx, id, local, {required}) {
  const {prefix, uidIsSha1} = ctx.schema.fileTree;
  if (typeof prefix !== 'string' || typeof uidIsSha1 !== 'boolean') {
    if (required) fail('the deployed file list cannot be compared: the file tree prefix and uid meaning are not pinned (EVIDENCE.fileTree)');
    return {compared: false, reason: 'file tree shape not pinned yet'};
  }
  if (required && uidIsSha1 !== true) fail('the deployed file contents cannot be compared with the manifest (uid is not a SHA-1); the design needs revising before a content deploy');
  const remote = flattenFiles((await ctx.api('GET', `/v6/deployments/${id}/files`)).json, {prefix});
  return {compared: true, ...compareFiles(remote, local, {uidIsSha1})};
}

// Anonymous: the deployment API record must be refused without a token, and the dashboard inspector URL must
// send a cookie-free client to the Vercel login.
async function exposure(ctx, deployment) {
  const findings = [];
  const api = await ctx.request({origin: API_ORIGIN, path: `/v13/deployments/${deployment.id}`, method: 'GET', headers: {Accept: 'application/json'}});
  if (api.error || !ctx.schema.anonymousApiStatuses.includes(api.status)) findings.push(`anonymous API request for the deployment returned ${api.error || api.status}, not a refusal`);
  if (deployment.inspectorUrl) {
    const url = new URL(deployment.inspectorUrl);
    const page = await ctx.request({origin: url.origin, path: url.pathname, method: 'GET', headers: {Accept: 'text/html'}});
    const redirect = [301, 302, 303, 307, 308].includes(page.status);
    const problem = page.error ? page.error : redirect ? loginRedirectProblem(page.headers?.location, deployment.inspectorUrl) : [401, 403].includes(page.status) ? null : `status ${page.status}`;
    if (problem) findings.push(`dashboard inspector URL without cookies: ${problem}`);
  }
  return findings;
}

async function anonymousSweep(ctx, hosts, {files, dir, nonce = null, swShell = [], mode = 'protected'}) {
  const origins = parseOrigins([...new Set([...hosts, ...ctx.target.productionHostnames])].map(host => 'https://' + host));
  return sweep({origins, files, dir, nonce, swShell, mode, request: ctx.request});
}

// Deletes a deployment that is not the anchor and verifies that it is gone: the API confirms, the deployment is
// no longer served (documented deleted status), holds no alias and is not listed as live, and the anchor is
// still current production. A failure is recorded and reported; it is never read as deleted.
export async function deleteAndVerify(ctx, id, {hosts = [], files = [], reason, anchorRunMeta}) {
  if (!DEPLOYMENT_ID.test(id)) fail('refusing to delete: malformed deployment id');
  const anchor = existsSync(join(ctx.root, ANCHOR_RECORD)) ? readJson(join(ctx.root, ANCHOR_RECORD), 'the anchor record') : null;
  if (anchor && anchor.deploymentId === id) fail('refusing to delete the production anchor');
  const result = {deploymentId: id, reason, requestedAt: new Date(ctx.clock()).toISOString(), confirmed: false, verified: false, problems: []};
  try {
    const current = await ctx.api('GET', `/v13/deployments/${id}`, {accept: [200, ...ctx.schema.deletedStatuses]});
    if (current.status === 200) {
      // A production deployment is deleted only if it is one of this tool's own previews that became production
      // (promoted or aliased by mistake): its content must come off at once. Anything else is the maintainer's.
      const meta = isObject(current.json?.meta) ? current.json.meta : {};
      if (current.json?.target === 'production' && (anchorRunMeta || meta.atlasAnchor || (!meta.atlasCandidate && !meta.atlasSentinel)))
        fail('refusing to delete a production deployment that this tool did not create as a preview');
      if (anchorRunMeta) {
        if (current.json?.id !== id || current.json.projectId !== ctx.target.projectId ||
            ![null, 'preview'].includes(current.json.target) || !metaMatches(meta, anchorRunMeta))
          fail('the deployment no longer matches this anchor run; review it in the dashboard');
        const {json} = await ctx.api('GET', `/v9/projects/${ctx.target.projectId}`);
        const {production} = checkProject(json, {projectId: ctx.target.projectId, teamId: ctx.target.teamId});
        if (production?.id === id) fail('refusing to delete the current production target');
      }
      checkDeleted((await ctx.api('DELETE', `/v13/deployments/${id}`)).json, id);
      result.confirmed = true;
    } else result.confirmed = 'already gone';
    audit(ctx.root, {event: 'delete', deploymentId: id, reason}, ctx.redact);
    const after = await ctx.api('GET', `/v13/deployments/${id}`, {accept: [200, ...ctx.schema.deletedStatuses]});
    if (after.status === 200) result.problems.push('the deployment is still returned by the API after deletion');
    const aliases = await ctx.api('GET', `/v2/deployments/${id}/aliases`, {accept: [200, 404]});
    if (aliases.status === 200 && checkAliases(aliases.json).length) result.problems.push('the deployment still holds aliases');
    const live = (await listDeployments(ctx)).filter(item => item.id === id && item.readyState !== 'DELETED');
    if (live.length) result.problems.push('the deployment is still listed as live');
    if (anchor) {
      const {json} = await ctx.api('GET', `/v9/projects/${ctx.target.projectId}`);
      const production = checkProject(json, {projectId: ctx.target.projectId, teamId: ctx.target.teamId}).production;
      if (!production || production.id !== anchor.deploymentId) result.problems.push('the production anchor is no longer current after the deletion');
    }
    if (hosts.length) {
      const swept = await anonymousSweep(ctx, hosts, {files, dir: null, mode: 'deleted'});
      result.sweep = {requests: swept.requests, passed: swept.passed, findings: swept.findings.length};
      if (!swept.passed) result.problems.push(`the deleted URLs still answer outside the refusal set:\n${formatFindings(swept.findings, 5)}`);
    }
    result.verified = !result.problems.length;
  } catch (error) {
    if (!(error instanceof WebCandidateError)) throw error;
    result.problems.push(ctx.redact(error.message));
  }
  result.finishedAt = new Date(ctx.clock()).toISOString();
  audit(ctx.root, {event: result.verified ? 'delete-verified' : 'DELETE-NOT-VERIFIED', deploymentId: id, problems: result.problems}, ctx.redact);
  return result;
}
const deletionText = result => result.verified ? `deployment ${result.deploymentId} deleted and verified`
  : `DELETION OF ${result.deploymentId} NOT VERIFIED:\n  ${result.problems.join('\n  ')}\nDelete it in the Vercel dashboard (Deployments, then Delete) and run node scripts/web-candidate.mjs delete to verify removal, then audit.`;

// ---- Incidents: a deployment whose removal is not verified blocks every further deployment ------------------------
//
// An incident file is written before each upload starts and is closed only on positive
// evidence: the deployment was resolved and recorded, or it was deleted and the deletion verified, or its absence
// was verified. A crash, a lost lookup or an unverified deletion therefore leaves it open, and while any incident
// is open anchor, sentinel and deploy refuse. `delete` retries the cleanup of every open incident.

const readIncident = path => {
  const incident = readJson(path, `the incident record ${path}`);
  if (!isObject(incident) || incident.schema !== 'atlas-web-candidate-incident/1' || !['open', 'closed'].includes(incident.status))
    fail(`the incident record ${path} is malformed; review it (it may describe a deployment that still exists)`);
  return incident;
};
export function openIncidents(ctx) {
  const dir = join(ctx.root, INCIDENT_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(name => name.endsWith('.json')).sort().map(name => ({...readIncident(join(dir, name)), file: `${INCIDENT_DIR}/${name}`}))
    .filter(incident => incident.status !== 'closed');
}
const incidentLine = incident => `${incident.file || incidentPath(incident.id)}: ${incident.kind} ${incident.deploymentId || incident.host || '(deployment not identified)'}, ${incident.problems.at(-1) || 'open'}`;
function requireNoIncident(ctx) {
  const open = openIncidents(ctx);
  if (open.length) fail(`${open.length} open incident(s): a deployment may still exist whose removal is not verified:\n  ${open.map(incidentLine).join('\n  ')}\n` +
    'No further deployment until it is resolved: run node scripts/web-candidate.mjs delete (it retries the cleanup and verifies it), or delete the deployment in the Vercel dashboard and run delete again.');
}
function saveIncident(ctx, incident, event) {
  const {file, ...data} = incident;
  data.updatedAt = new Date(ctx.clock()).toISOString();
  writeJson(join(ctx.root, incidentPath(data.id)), data);
  audit(ctx.root, {event, incident: data.id, kind: data.kind, deploymentId: data.deploymentId, host: data.host, status: data.status, problem: data.problems.at(-1) || null}, ctx.redact);
}
function startIncident(ctx, {kind, meta, files, recordPath}) {
  const incident = {schema: 'atlas-web-candidate-incident/1', id: `${kind}-${meta.atlasRun}`, status: 'open', stage: 'uploading', kind, projectId: ctx.target.projectId,
    meta, host: null, deploymentId: null, recordPath, files, openedAt: new Date(ctx.clock()).toISOString(),
    problems: ['the upload started; this stays open until the deployment is recorded or its removal is verified']};
  saveIncident(ctx, incident, 'incident-opened');
  return incident;
}
function closeIncident(ctx, incident, closure) {
  incident.status = 'closed';
  incident.stage = 'closed';
  incident.closure = closure;
  incident.closedAt = new Date(ctx.clock()).toISOString();
  saveIncident(ctx, incident, 'incident-closed');
}
function keepIncident(ctx, incident, problems) {
  incident.status = 'open';
  incident.stage = 'CLEANUP NOT VERIFIED';
  incident.problems.push(...problems.map(problem => ctx.redact(problem).slice(0, 2000)));
  saveIncident(ctx, incident, 'INCIDENT');
}
// A known deployment whose deletion could not be verified (postflight cleanup, sentinel-confirm, delete).
function deletionIncident(ctx, deletion, {kind, hosts = [], files = [], recordPath = null}) {
  const path = join(ctx.root, incidentPath(`deletion-${deletion.deploymentId}`));
  const incident = existsSync(path) ? readIncident(path) : {schema: 'atlas-web-candidate-incident/1', id: `deletion-${deletion.deploymentId}`, status: 'open', kind,
    projectId: ctx.target.projectId, meta: null, host: hosts[0] || null, deploymentId: deletion.deploymentId, hosts, recordPath, files, openedAt: new Date(ctx.clock()).toISOString(), problems: []};
  keepIncident(ctx, incident, deletion.problems.length ? deletion.problems : ['the deletion was not verified']);
  return incident;
}
const incidentText = incident => `INCIDENT ${incident.file || incidentPath(incident.id)} stays open; anchor, sentinel and deploy refuse until node scripts/web-candidate.mjs delete verifies the removal.`;

// ---- Finding this run's deployment without trusting a single lookup ---------------------------------------------

const runMeta = () => randomBytes(8).toString('hex');
const metaMatches = (actual, expected) => isObject(actual) && Object.entries(expected).every(([key, value]) => actual[key] === value);
const anchorDeploymentId = ctx => {
  const path = join(ctx.root, ANCHOR_RECORD);
  return existsSync(path) ? readJson(path, 'the anchor record').deploymentId : null;
};

// The project's live deployments that carry this run's unique metadata (atlasRun is random per upload, so no
// other run, earlier candidate or the anchor can match). `exact`: those that also serve the reported hostname.
// `foreign`: a live deployment that serves the reported hostname without this run's metadata; never touched.
async function runDeployments(ctx, {host, meta}) {
  const anchorId = anchorDeploymentId(ctx);
  const live = (await listDeployments(ctx)).filter(item => item.readyState !== 'DELETED');
  const ours = live.filter(item => metaMatches(item.meta, meta) && item.id !== anchorId && DEPLOYMENT_ID.test(item.id));
  return {ours, exact: host ? ours.filter(item => item.url === host) : ours,
    foreign: host ? live.filter(item => item.url === host && !ours.includes(item)) : []};
}

// The id of the deployment the CLI reported, from the documented lookup by hostname, checked against the exact
// project, hostname and this run's metadata. A lookup that fails, times out or returns anything else is not
// trusted: the caller then removes the run's deployment (found through the deployment list) and stops.
async function resolveDeployment(ctx, {host, meta}) {
  const problems = [];
  try {
    const {json} = await ctx.api('GET', `/v13/deployments/${host}`);
    const id = isObject(json) ? json.id : undefined;
    if (typeof id !== 'string' || !DEPLOYMENT_ID.test(id)) problems.push('the lookup by hostname returned a missing or malformed deployment id');
    else if (id === anchorDeploymentId(ctx)) problems.push('the lookup by hostname returned the production anchor');
    else if (json.projectId !== ctx.target.projectId) problems.push('the lookup by hostname returned a deployment of another project');
    else if (json.url !== host) problems.push('the lookup by hostname returned a deployment with another hostname');
    else if (!metaMatches(json.meta, meta)) problems.push("the lookup by hostname returned a deployment without this run's metadata");
    else return {id, problems};
  } catch (error) {
    if (!(error instanceof WebCandidateError)) throw error;
    problems.push(error.message);
  }
  return {id: null, problems};
}

// Removes whatever this run created and verifies the removal. Deletes only live deployments of the configured
// project carrying this run's metadata (never the anchor, never a foreign deployment). Closes the incident only
// when every such deployment was deleted and verified, or when the reported hostname is verifiably gone and no
// live deployment carries the metadata.
async function cleanupRun(ctx, incident, {reason}) {
  const problems = [];
  const deletions = [];
  try {
    const found = await runDeployments(ctx, {host: incident.host, meta: incident.meta});
    if (found.foreign.length) problems.push(`${found.foreign.map(item => item.id).join(', ')} serves the reported hostname without this run's metadata; not touched`);
    if (found.ours.length === 1) incident.deploymentId ||= found.ours[0].id;
    for (const item of found.ours) {
      const deletion = await deleteAndVerify(ctx, item.id, {hosts: [item.url], files: incident.files || [], reason,
        anchorRunMeta: incident.kind === 'anchor' ? incident.meta : undefined});
      deletions.push(deletion);
      if (!deletion.verified) problems.push(...deletion.problems.map(problem => `${item.id}: ${problem}`));
    }
    if (incident.kind === 'anchor') {
      const {json} = await ctx.api('GET', `/v9/projects/${ctx.target.projectId}`);
      const {production} = checkProject(json, {projectId: ctx.target.projectId, teamId: ctx.target.teamId});
      if (production && (production.id === incident.deploymentId || metaMatches(production.meta, incident.meta))) {
        incident.deploymentId ||= production.id;
        problems.push(`${production.id} is still the production target; review and remove it in the dashboard before running delete again`);
      }
    }
    if (!found.ours.length && incident.host) {
      const gone = await ctx.api('GET', `/v13/deployments/${incident.host}`, {accept: [200, ...ctx.schema.deletedStatuses]});
      if (gone.status === 200) problems.push(`${incident.host} is still served by a deployment that the list does not show with this run's metadata`);
    }
  } catch (error) {
    if (!(error instanceof WebCandidateError)) throw error;
    problems.push(error.message);
  }
  if (!problems.length) {
    closeIncident(ctx, incident, deletions.length ? `deleted and verified: ${deletions.map(item => item.deploymentId).join(', ')}` : 'absence verified: no live deployment carries this run\'s metadata');
    return {verified: true, deletions, text: deletions.length ? deletions.map(deletionText).join('\n') : 'No deployment of this run remains (verified).'};
  }
  keepIncident(ctx, incident, problems);
  return {verified: false, deletions, text: `CLEANUP NOT VERIFIED:\n  ${problems.map(ctx.redact).join('\n  ')}\n${incidentText(incident)}`};
}

// Uploads under an open incident and resolves the new deployment's id. Any failure after
// the upload started verifies cleanup or leaves the incident open for review.
async function uploadRun(ctx, kind, dir, meta, {files, recordPath}) {
  ctx.cli.version();
  const incident = startIncident(ctx, {kind, meta, files, recordPath});
  let outcome;
  try {
    // The CLI runs inside the staged directory, so nothing it writes can land at the repository root.
    outcome = ctx.cli.deploy(kind, {dir, projectId: ctx.target.projectId, teamId: ctx.target.teamId, productionHostnames: ctx.target.productionHostnames, meta}, dir);
  } catch (error) {
    const cleanup = await cleanupRun(ctx, incident, {reason: 'the CLI call failed'});
    fail(`the Vercel CLI call failed: ${ctx.redact(error.message).split('\n')[0]}\n${cleanup.text}`);
  }
  audit(ctx.root, {event: 'cli-deploy', kind, meta, status: outcome.status, url: outcome.url, urls: outcome.urls, outputProblem: outcome.outputProblem}, ctx.redact);
  if (!outcome.url) {
    const cleanup = await cleanupRun(ctx, incident, {reason: 'created by a failed CLI call'});
    const tail = (outcome.stderr || outcome.error || '').trim().split('\n').slice(-6).join('\n  ');
    fail(`the Vercel CLI did not report exactly one deployment URL (exit ${outcome.status ?? outcome.signal}, ${outcome.urls} URLs${outcome.outputProblem ? '; ' + outcome.outputProblem : ''})` + (tail ? `:\n  ${tail}` : '') + `\n${cleanup.text}`);
  }
  incident.host = VERCEL_APP_URL.exec(outcome.url)[1];
  incident.stage = 'resolving the deployment id';
  saveIncident(ctx, incident, 'incident-progress');
  const resolved = await resolveDeployment(ctx, {host: incident.host, meta});
  if (!resolved.id) {
    // Recovery: the run's deployment is identified by hostname, project and run metadata and removed (verified).
    const cleanup = await cleanupRun(ctx, incident, {reason: 'the deployment id could not be resolved'});
    fail(`the ${kind} ${incident.host} was uploaded but its deployment id could not be resolved:\n  ${resolved.problems.map(ctx.redact).join('\n  ')}\n` +
      `Recovery by hostname, project and run metadata: ${cleanup.text}`);
  }
  incident.deploymentId = resolved.id;
  incident.stage = 'resolved; local record pending';
  saveIncident(ctx, incident, 'incident-progress');
  return {id: resolved.id, host: incident.host, incident};
}

// Writes the local record of a resolved deployment, then closes its incident. If the record cannot be written the
// deployment is removed (verified) or the incident stays open.
async function recordRun(ctx, incident, path, record) {
  try { writeJson(path, record); } catch (error) {
    const cleanup = await cleanupRun(ctx, incident, {reason: 'the local record could not be written'});
    fail(`the local deployment record could not be written (${ctx.redact(error.message).split('\n')[0]})\n${cleanup.text}`);
  }
  closeIncident(ctx, incident, `recorded as ${incident.deploymentId}`);
}

// Runs `fn` for a deployment that now exists and is recorded; any failure deletes it and reports both outcomes. An
// unverified deletion opens an incident.
async function guarded(ctx, id, cleanup, fn) {
  try { return await fn(); } catch (error) {
    if (!(error instanceof WebCandidateError)) throw error;
    const deletion = await deleteAndVerify(ctx, id, {hosts: cleanup.hosts, files: cleanup.files,
      reason: 'failed check: ' + ctx.redact(error.message).split('\n')[0], anchorRunMeta: cleanup.incident?.meta});
    if (cleanup.onDeletion) cleanup.onDeletion(deletion);
    let incident = cleanup.incident;
    if (incident) {
      if (deletion.verified) closeIncident(ctx, incident, 'deleted and verified: ' + id);
      else keepIncident(ctx, incident, deletion.problems);
    } else if (!deletion.verified) incident = deletionIncident(ctx, deletion, cleanup);
    const action = deletion.verified ? 'The deployment was deleted automatically: ' :
      deletion.confirmed === true ? 'Vercel confirmed it was deleted automatically, but cleanup verification failed.\n' : '';
    fail(`${ctx.redact(error.message)}\n${action}${deletionText(deletion)}${deletion.verified ? '' : '\n' + incidentText(incident)}`);
  }
}

// ---- Commands -----------------------------------------------------------------------------------------------------

export async function runPreflight(ctx) {
  const {result} = await preflight(ctx);
  audit(ctx.root, {event: 'preflight', passed: true}, ctx.redact);
  return result;
}

export async function createAnchor(ctx) {
  requireNoIncident(ctx);
  const pre = await preflight(ctx);
  if (pre.production) {
    const anchor = existsSync(join(ctx.root, ANCHOR_RECORD)) ? readJson(join(ctx.root, ANCHOR_RECORD), 'the anchor record') : null;
    if (anchor && anchor.deploymentId === pre.production.id && pre.production.meta.atlasAnchor === ANCHOR_ID() && anchor.status === 'current' && pre.production.readyState === 'READY')
      return {anchor, created: false};
    // Observed 2026-12-16: the production target is a failed (ERROR) deployment left by the old Git setup. It is never
    // adopted as the anchor and never deleted by this tool (it was not created here).
    if (pre.production.readyState !== 'READY')
      fail(`the project's production target is a ${pre.production.readyState} deployment that this tool did not create; it is never used as the anchor. ` +
        'Delete it in the dashboard (RELEASE.md section 2a, W4 dashboard settings), then run preflight until no production target and no live deployment remain');
    fail(`the project already has a production deployment that is not this tool's anchor; review it (design section 6, step 4) before any candidate`);
  }
  // The anchor starts from an empty project: any live deployment left over (for example an old preview) is reviewed
  // and deleted by the maintainer first, so the anchor is the only production deployment the project has ever served.
  const live = pre.deployments.filter(item => item.readyState !== 'DELETED');
  if (live.length) fail(`the project still lists ${live.length} live deployment${live.length === 1 ? '' : 's'} (${[...new Set(live.map(item => `${item.target || 'preview'} ${item.readyState}`))].join(', ')}); delete ${live.length === 1 ? 'it' : 'them'} in the dashboard before creating the anchor`);
  const files = stageAnchor(ctx.root);
  await confirm(ctx.prompt, `Create the production anchor (placeholder only) in project ${ctx.target.projectId}? Type "anchor ${ctx.target.projectId}": `, `anchor ${ctx.target.projectId}`, 'the anchor');
  const meta = {atlasAnchor: ANCHOR_ID(), atlasRun: runMeta()};
  const {id, host, incident} = await uploadRun(ctx, 'anchor', join(ctx.root, dirname(dirname(ANCHOR_OUTPUT))), meta, {files, recordPath: ANCHOR_RECORD});
  const record = await guarded(ctx, id, {incident, hosts: [host], files}, async () => {
    const deployment = await inspect(ctx, id, {kind: 'anchor', meta, host});
    const filesCheck = await checkFilesOf(ctx, id, files, {required: false});
    // The settings are read again after the upload; the dashboard confirmations typed before it in this run (same
    // UTC day) are reused rather than asked again while the new deployment waits for its checks.
    const after = await preflight(ctx, {confirmed: pre.result.dashboardConfirmations});
    if (!after.production || after.production.id !== id || after.production.url !== host || after.production.readyState !== 'READY' ||
        !metaMatches(after.production.meta, meta)) fail('the new anchor is not the current verified production deployment');
    return {schema: 'atlas-web-candidate-anchor/1', projectId: ctx.target.projectId, anchorId: ANCHOR_ID(), deploymentId: id, hosts: deployment.hosts,
      createdAt: new Date(ctx.clock()).toISOString(), deploymentEvidence: deployment.evidence, files: filesCheck, status: 'sweep pending'};
  });
  await recordRun(ctx, incident, ANCHOR_RECORD, record);
  // The anchor is never deleted by this tool: a failed sweep stops here and needs the maintainer's review.
  const swept = await anonymousSweep(ctx, record.hosts, {files, dir: join(ctx.root, ANCHOR_OUTPUT, 'static')});
  const findings = await exposure(ctx, {id, inspectorUrl: null});
  record.sweep = {at: swept.finishedAt, requests: swept.requests, passed: swept.passed && !findings.length, findings: swept.findings.length + findings.length};
  record.status = record.sweep.passed ? 'current' : 'SWEEP FAILED';
  writeJson(join(ctx.root, ANCHOR_RECORD), record);
  audit(ctx.root, {event: 'anchor', deploymentId: id, status: record.status}, ctx.redact);
  if (!record.sweep.passed) fail(`the anchor sweep failed; the anchor stays (it serves only the placeholder) but no candidate may follow:\n${formatFindings(swept.findings)}${findings.length ? '\n  ' + findings.join('\n  ') : ''}`);
  return {anchor: record, created: true};
}

const sentinelMeta = nonce => ({atlasSentinel: sha('sha256', nonce).slice(0, 12)});

export async function deploySentinel(ctx) {
  requireNoIncident(ctx);
  const shape = readJson(join(ctx.root, SENTINEL_RECORD), 'the sentinel shape record (run shape first)');
  checkSentinel(ctx.root, shape);
  const pre = await preflight(ctx);
  requireAnchor(ctx, pre);
  const previous = existsSync(join(ctx.root, SENTINEL_DEPLOYMENT)) ? readJson(join(ctx.root, SENTINEL_DEPLOYMENT), 'the sentinel deployment record') : null;
  if (previous && previous.deletion?.verified !== true) fail('a previous sentinel deployment was not deleted and verified; run delete first');
  await confirm(ctx.prompt, 'Deploy the sentinel (random bytes and a nonce, no application content) as a protected preview? Type "sentinel": ', 'sentinel', 'the sentinel');
  // Immediately before the upload (the confirmation may have waited): no incident, settings and anchor again, the
  // staged bytes unchanged.
  requireNoIncident(ctx);
  requireAnchor(ctx, await preflight(ctx, {record: false, confirmed: pre.result.dashboardConfirmations}));
  checkSentinel(ctx.root, shape);
  const meta = {...sentinelMeta(shape.nonce), atlasRun: runMeta()};
  const dir = join(ctx.root, dirname(dirname(SENTINEL_OUTPUT_DIR)));
  const path = join(ctx.root, SENTINEL_DEPLOYMENT);
  const record = {schema: 'atlas-web-candidate-sentinel-deployment/1', projectId: ctx.target.projectId, commit: shape.commit, meta,
    uploadRehearsal: {apparentBytes: shape.shapeAccounting?.apparentBytes ?? null, uniqueBytes: shape.shapeAccounting?.uniqueBytes ?? null, files: shape.files.length},
    deployedAt: null, deploymentId: null, hosts: [], passed: false, positiveControl: null, deletion: null};
  let deployed;
  try { deployed = await uploadRun(ctx, 'sentinel', dir, meta, {files: shape.files, recordPath: SENTINEL_DEPLOYMENT}); } catch (error) {
    if (!(error instanceof WebCandidateError)) throw error;
    // The rehearsal outcome is kept; the deletion counts as verified only if the run's cleanup verified it.
    const incidentFile = incidentPath(`sentinel-${meta.atlasRun}`);
    if (!existsSync(join(ctx.root, incidentFile))) throw error;
    const incident = readIncident(join(ctx.root, incidentFile));
    record.uploadRehearsal.uploaded = !/did not report exactly one deployment URL|CLI call failed/.test(error.message);
    record.uploadRehearsal.failure = ctx.redact(error.message).slice(0, 2000);
    record.deploymentId = incident.deploymentId;
    record.hosts = incident.host ? [incident.host] : [];
    record.deletion = incident.status === 'closed' ? {verified: true, closure: incident.closure, incident: incidentFile}
      : {verified: false, incident: incidentFile, problems: incident.problems.slice(1)};
    writeJson(path, record);
    throw error;
  }
  record.uploadRehearsal.uploaded = true;
  record.deploymentId = deployed.id;
  record.hosts = [deployed.host];
  record.deployedAt = new Date(ctx.clock()).toISOString();
  await recordRun(ctx, deployed.incident, path, record);
  const id = deployed.id;
  const sentinelDir = join(ctx.root, SENTINEL_OUTPUT_DIR, 'static');
  await guarded(ctx, id, {kind: 'sentinel', hosts: [deployed.host], files: shape.files, recordPath: SENTINEL_DEPLOYMENT,
    onDeletion: deletion => { record.deletion = deletion; writeJson(path, record); }}, async () => {
    const deployment = await inspect(ctx, id, {kind: 'sentinel', meta});
    record.hosts = deployment.hosts;
    record.files = await checkFilesOf(ctx, id, shape.files, {required: false});
    const after = await preflight(ctx, {confirmed: pre.result.dashboardConfirmations});
    requireAnchor(ctx, after);
    const swept = await anonymousSweep(ctx, deployment.hosts, {files: shape.files, dir: sentinelDir, nonce: shape.nonce});
    const findings = await exposure(ctx, deployment);
    record.sweep = {at: swept.finishedAt, requests: swept.requests, passed: swept.passed, findings: swept.findings.length, exposure: findings};
    writeJson(path, record);
    if (!swept.passed || findings.length) fail(`the sentinel is reachable without the owner's login:\n${formatFindings(swept.findings)}${findings.length ? '\n  ' + findings.join('\n  ') : ''}`);
  });
  record.passed = true;
  record.sweptAt = new Date(ctx.clock()).toISOString();
  writeJson(path, record);
  audit(ctx.root, {event: 'sentinel', deploymentId: id, passed: true}, ctx.redact);
  return record;
}

export async function confirmSentinel(ctx) {
  const record = readJson(join(ctx.root, SENTINEL_DEPLOYMENT), 'the sentinel deployment record (run sentinel first)');
  const shape = readJson(join(ctx.root, SENTINEL_RECORD), 'the sentinel shape record');
  if (!record.passed || record.deletion || !record.deploymentId) fail('there is no passed, live sentinel to confirm');
  if (!isObject(record.meta) || sentinelMeta(shape.nonce).atlasSentinel !== record.meta.atlasSentinel) fail('the sentinel shape record changed after the deployment');
  if (ctx.clock() - Date.parse(record.sweptAt) > FRESHNESS_MS) fail('the sentinel sweep is more than two hours old; delete the sentinel and run it again');
  const answer = await ctx.prompt(`Open https://${record.hosts[0]} in the dedicated "Atlas candidate" profile (signed in to Vercel). Type the 16 characters after "atlas-sentinel-": `);
  if (answer !== shape.nonce.slice(0, 16)) {
    audit(ctx.root, {event: 'sentinel-positive-control-failed', deploymentId: record.deploymentId}, ctx.redact);
    fail('the typed nonce does not match: the positive control failed (the sentinel stays; run sentinel-confirm again or delete)');
  }
  record.positiveControl = {at: new Date(ctx.clock()).toISOString(), method: 'maintainer typed the nonce shown in the dedicated profile'};
  record.deletion = await deleteAndVerify(ctx, record.deploymentId, {hosts: record.hosts, files: shape.files, reason: 'sentinel completed'});
  writeJson(join(ctx.root, SENTINEL_DEPLOYMENT), record);
  if (!record.deletion.verified) {
    const incident = deletionIncident(ctx, record.deletion, {kind: 'sentinel', hosts: record.hosts, files: shape.files, recordPath: SENTINEL_DEPLOYMENT});
    fail(`${deletionText(record.deletion)}\n${incidentText(incident)}`);
  }
  return record;
}

// Steps 1 to 6 of design section 7 passed less than two hours ago, for this project and commit.
function requireSentinel(ctx, commit) {
  const record = readJson(join(ctx.root, SENTINEL_DEPLOYMENT), 'the sentinel deployment record (run sentinel and sentinel-confirm first)');
  if (record.projectId !== ctx.target.projectId || record.commit !== commit) fail('the sentinel was run for another project or commit');
  if (!record.passed || !record.positiveControl || record.deletion?.verified !== true) fail('the sentinel steps are incomplete (sweep, positive control and verified deletion are all required)');
  if (ctx.clock() - Date.parse(record.sweptAt) > FRESHNESS_MS) fail('the sentinel checks are more than two hours old; run sentinel and sentinel-confirm again');
  return record;
}

const liveRecord = record => record && record.deploymentId && !record.deletion?.verified;

export async function deployCandidate(ctx) {
  requireEvidence('settings', ctx.schema);
  requireEvidence('deployment', ctx.schema);
  const {prefix, uidIsSha1} = ctx.schema.fileTree;
  if (typeof prefix !== 'string' || uidIsSha1 !== true) fail('the deployed file tree shape is not pinned (EVIDENCE.fileTree); the content cannot be compared after upload');
  requireNoIncident(ctx);
  // 1. Fresh approval and package verification (W2 check-package: approval on main now, inputs, re-derived output,
  //    byte-for-byte rebuild).
  const {record: packaged, manifest} = ctx.packageCheck({root: ctx.root, env: ctx.env, clock: ctx.clock});
  const commit = packaged.commit;
  const path = join(ctx.root, deploymentRecordPath(commit));
  const noLiveRecord = () => { if (existsSync(path) && liveRecord(readJson(path, 'the deployment record'))) fail('this commit already has a live candidate deployment; delete it first'); };
  noLiveRecord();
  // 2. Settings, anchor and sentinel.
  const pre = await preflight(ctx);
  requireAnchor(ctx, pre);
  requireSentinel(ctx, commit);
  // 3. The maintainer types the commit.
  await confirm(ctx.prompt, `Deploy commit ${commit} as a protected preview (not a web release, delete by ${packaged.deleteBy})? Type its first 12 characters: `, commit.slice(0, 12), 'the commit');
  // 4. Immediately before the upload, after the confirmation (which may have waited): no incident and no live
  //    record, the protection settings and anchor again, the sentinel still fresh, the approval still current now,
  //    the staged bytes and manifest unchanged.
  requireNoIncident(ctx);
  noLiveRecord();
  const last = ctx.verifyApproval({root: ctx.root, env: ctx.env, now: ctx.clock()});
  if (last.head !== commit || last.approvalCommit !== packaged.approvalCommit || last.approval.expiresOn !== packaged.approval.expiresOn) fail('the approval changed after check-package; run fetch and check-package again');
  const final = await preflight(ctx, {record: false, confirmed: pre.result.dashboardConfirmations});
  requireAnchor(ctx, final);
  requireSentinel(ctx, commit);
  checkStaged(ctx.root, OUTPUT_DIR, manifest.files);
  if (sha('sha256', readFileSync(join(ctx.root, MANIFEST))) !== packaged.output.manifestSha256) fail('the manifest changed after check-package');
  const meta = {atlasCandidate: commit.slice(0, 12), atlasDeleteBy: packaged.deleteBy, atlasRun: runMeta()};
  const deployed = await uploadRun(ctx, 'candidate', join(ctx.root, dirname(dirname(OUTPUT_DIR))), meta, {files: manifest.files, recordPath: deploymentRecordPath(commit)});
  const id = deployed.id;
  const record = {schema: 'atlas-web-candidate-deployment/1', status: 'deployed; maintainer acceptance pending; not a web release', commit,
    approvalCommit: packaged.approvalCommit, approval: packaged.approval, manifestSha256: packaged.output.manifestSha256, projectId: ctx.target.projectId,
    deploymentId: id, hosts: [deployed.host], meta, deployedAt: new Date(ctx.clock()).toISOString(), deleteBy: packaged.deleteBy,
    preflight: final.result, postflight: [], sweeps: [], deletion: null, deviceCleanup: []};
  await recordRun(ctx, deployed.incident, path, record);
  audit(ctx.root, {event: 'deploy', commit, deploymentId: id}, ctx.redact);
  await guarded(ctx, id, {kind: 'candidate', hosts: [deployed.host], files: manifest.files, recordPath: deploymentRecordPath(commit),
    onDeletion: deletion => { record.deletion = deletion; if (deletion.verified) record.status = 'deleted after a failed check'; writeJson(path, record); }},
  () => postflightChecks(ctx, record, manifest));
  writeJson(path, record);
  return record;
}

// Postflight (design sections 6.3, 8 and 9): settings again, identity, target, aliases, metadata, environment,
// uploaded file inventory against the manifest, anchor still current, anonymous sweep and API exposure.
async function postflightChecks(ctx, record, manifest) {
  const deployment = await inspect(ctx, record.deploymentId, {kind: 'candidate', meta: record.meta});
  record.hosts = deployment.hosts;
  const files = await checkFilesOf(ctx, record.deploymentId, manifest.files, {required: true});
  const after = await preflight(ctx, {record: false});
  requireAnchor(ctx, after);
  const swept = await anonymousSweep(ctx, deployment.hosts, {files: manifest.files, dir: join(ctx.root, OUTPUT_DIR, 'static'), swShell: manifest.shell});
  const findings = await exposure(ctx, deployment);
  const at = new Date(ctx.clock()).toISOString();
  record.postflight.push({at, target: 'preview', hosts: deployment.hosts, files, settings: 'passed'});
  record.sweeps.push({at: swept.finishedAt, requests: swept.requests, passed: swept.passed, findings: swept.findings.length, exposure: findings});
  writeJson(join(ctx.root, deploymentRecordPath(record.commit)), record);
  if (!swept.passed || findings.length) fail(`the candidate is reachable without the owner's login:\n${formatFindings(swept.findings)}${findings.length ? '\n  ' + findings.join('\n  ') : ''}`);
  audit(ctx.root, {event: 'postflight', deploymentId: record.deploymentId, passed: true}, ctx.redact);
}

function latestLiveCandidate(ctx) {
  const manifest = readJson(join(ctx.root, MANIFEST), 'the package manifest (run package first)');
  const path = join(ctx.root, deploymentRecordPath(String(manifest.commit)));
  const record = readJson(path, 'the deployment record (run deploy first)');
  return {record, manifest, path};
}

export async function runPostflight(ctx) {
  requireEvidence('deployment', ctx.schema);
  const {record, manifest} = latestLiveCandidate(ctx);
  if (!liveRecord(record)) fail('the candidate deployment is already deleted');
  const path = join(ctx.root, deploymentRecordPath(record.commit));
  await guarded(ctx, record.deploymentId, {kind: 'candidate', hosts: record.hosts, files: manifest.files, recordPath: deploymentRecordPath(record.commit),
    onDeletion: deletion => { record.deletion = deletion; if (deletion.verified) record.status = 'deleted after a failed check'; writeJson(path, record); }},
  () => postflightChecks(ctx, record, manifest));
  return record;
}

// Retries the cleanup of every open incident. A known deployment is deleted and verified (never the anchor); an
// unidentified one is looked up by its reported hostname and run metadata. Closed only on verified removal.
async function resolveIncidents(ctx) {
  const results = [];
  for (const incident of openIncidents(ctx)) {
    let verified = false;
    let text;
    if (incident.deploymentId && incident.deploymentId === anchorDeploymentId(ctx)) {
      keepIncident(ctx, incident, ['the incident names the production anchor; this tool never deletes it; review the project in the dashboard']);
      text = incidentText(incident);
    } else if (incident.meta) {
      const cleanup = await cleanupRun(ctx, incident, {reason: `incident ${incident.id}`});
      verified = cleanup.verified;
      text = cleanup.text;
    } else {
      const deletion = await deleteAndVerify(ctx, incident.deploymentId, {hosts: incident.hosts || [], files: incident.files || [], reason: `incident ${incident.id}`});
      verified = deletion.verified;
      if (verified) closeIncident(ctx, incident, `deleted and verified: ${incident.deploymentId}`);
      else keepIncident(ctx, incident, deletion.problems);
      text = deletionText(deletion) + (verified ? '' : '\n' + incidentText(incident));
    }
    // The kind's local record follows a verified removal.
    if (verified && incident.recordPath && existsSync(join(ctx.root, incident.recordPath))) {
      const record = readJson(join(ctx.root, incident.recordPath), 'the incident\'s deployment record');
      const sameRun = incident.meta && isObject(record.meta) && record.meta.atlasRun === incident.meta.atlasRun;
      if (sameRun || (record.deploymentId && record.deploymentId === incident.deploymentId)) {
        record.deletion = {deploymentId: incident.deploymentId, verified: true, incident: incidentPath(incident.id), finishedAt: new Date(ctx.clock()).toISOString()};
        if (record.schema === 'atlas-web-candidate-deployment/1') record.status = 'deleted; restorable by the owner for up to 30 days (Recently Deleted); device cleanup pending';
        writeJson(join(ctx.root, incident.recordPath), record);
      }
    }
    results.push({id: incident.id, verified, text});
  }
  return results;
}

// delete: open incidents first, then the live sentinel if any, else the live candidate. Always allowed, also after
// expiry.
export async function runDelete(ctx) {
  const incidents = await resolveIncidents(ctx);
  const sentinelPath = join(ctx.root, SENTINEL_DEPLOYMENT);
  const sentinel = existsSync(sentinelPath) ? readJson(sentinelPath, 'the sentinel deployment record') : null;
  if (liveRecord(sentinel)) {
    const shape = existsSync(join(ctx.root, SENTINEL_RECORD)) ? readJson(join(ctx.root, SENTINEL_RECORD), 'the sentinel shape record') : {files: []};
    sentinel.deletion = await deleteAndVerify(ctx, sentinel.deploymentId, {hosts: sentinel.hosts, files: shape.files, reason: 'maintainer delete'});
    writeJson(sentinelPath, sentinel);
    if (!sentinel.deletion.verified) deletionIncident(ctx, sentinel.deletion, {kind: 'sentinel', hosts: sentinel.hosts, files: shape.files, recordPath: SENTINEL_DEPLOYMENT});
    return {kind: 'sentinel', deletion: sentinel.deletion, incidents};
  }
  const manifestPath = join(ctx.root, MANIFEST);
  const candidate = existsSync(manifestPath) && existsSync(join(ctx.root, deploymentRecordPath(String(readJson(manifestPath, 'the package manifest').commit)))) ? latestLiveCandidate(ctx) : null;
  if (!candidate || !liveRecord(candidate.record)) {
    if (incidents.length) return {kind: 'incidents', deletion: null, incidents};
    fail('there is no live sentinel or candidate deployment in the local records; run audit to list the project');
  }
  const {record, manifest, path} = candidate;
  record.deletion = await deleteAndVerify(ctx, record.deploymentId, {hosts: record.hosts, files: manifest.files, reason: 'maintainer delete (acceptance or expiry)'});
  if (record.deletion.verified) record.status = 'deleted; restorable by the owner for up to 30 days (Recently Deleted); device cleanup pending';
  else deletionIncident(ctx, record.deletion, {kind: 'candidate', hosts: record.hosts, files: manifest.files, recordPath: deploymentRecordPath(record.commit)});
  writeJson(path, record);
  return {kind: 'candidate', deletion: record.deletion, incidents};
}

// audit: every deployment of the project, classified; flags anything that must not be there.
export async function runAudit(ctx) {
  const {result, production, deployments} = await preflight(ctx, {record: false});
  const anchor = existsSync(join(ctx.root, ANCHOR_RECORD)) ? readJson(join(ctx.root, ANCHOR_RECORD), 'the anchor record') : null;
  const now = ctx.clock();
  const flags = [];
  const rows = deployments.filter(item => item.readyState !== 'DELETED').map(item => {
    let kind = 'unknown';
    if (item.meta.atlasAnchor === ANCHOR_ID())
      kind = anchor?.deploymentId === item.id && anchor.projectId === ctx.target.projectId && anchor.anchorId === ANCHOR_ID() &&
        anchor.status === 'current' && anchor.sweep?.passed === true ? 'anchor' : 'unverified anchor';
    else if (item.meta.atlasCandidate) kind = 'candidate';
    else if (item.meta.atlasSentinel) kind = 'sentinel';
    const row = {id: item.id, kind, target: item.target ?? 'preview', state: item.readyState, createdAt: new Date(item.createdAt).toISOString(), deleteBy: item.meta.atlasDeleteBy || null};
    if (kind === 'unverified anchor') flags.push(`${item.id}: anchor placeholder has no verified local sweep; review it in the dashboard`);
    if (kind === 'unknown') flags.push(`${item.id}: not created by this tool (no candidate metadata); review and delete it`);
    if (kind !== 'anchor' && item.target === 'production') flags.push(`${item.id}: a production deployment that is not the anchor`);
    if (kind === 'candidate' && (!/^\d{4}-\d{2}-\d{2}$/.test(row.deleteBy || '') || now >= Date.parse(row.deleteBy + 'T00:00:00Z'))) flags.push(`${item.id}: candidate ${item.meta.atlasCandidate} is past its delete-by date ${row.deleteBy}; run delete`);
    if (kind === 'sentinel' && now - item.createdAt > FRESHNESS_MS) flags.push(`${item.id}: a sentinel older than two hours is still live; run delete`);
    return row;
  });
  if (!production || !anchor || production.id !== anchor.deploymentId) flags.push('the production anchor is not the current production deployment');
  if (production && production.readyState !== 'READY') flags.push(`the production target is a ${production.readyState} deployment; it is never an anchor (delete it in the dashboard)`);
  for (const incident of openIncidents(ctx)) flags.push(`open incident ${incidentLine(incident)}; run delete`);
  audit(ctx.root, {event: 'audit', deployments: rows.length, flags: flags.length}, ctx.redact);
  return {at: result.at, deployments: rows, flags};
}

const CLEANUP_STEPS = [
  'In the dedicated profile, DevTools > Application > Clear site data for the candidate origin (Android: Site settings > Clear & reset)',
  'chrome://serviceworker-internals lists no registration for the candidate origin',
  'The Application panel shows no Cache Storage, IndexedDB or local storage for the candidate origin',
  'Downloads and screenshots from the session are deleted or kept privately',
  'The dedicated profile is deleted, or kept only for candidates',
];
export async function deviceCleanup(ctx) {
  const {record, path} = latestLiveCandidate(ctx);
  if (record.deletion?.verified !== true) fail('delete the candidate (and verify the deletion) before recording device cleanup');
  const device = await ctx.prompt('Device and browser profile (for example "iQOO 13, Chrome profile Atlas candidate"): ');
  if (!/^[A-Za-z0-9 ,.()_-]{3,80}$/.test(device)) fail('describe the device in 3 to 80 plain characters');
  for (const step of CLEANUP_STEPS) await confirm(ctx.prompt, `${step}. Done? Type "yes": `, 'yes', 'the device cleanup step');
  record.deviceCleanup.push({device, at: new Date(ctx.clock()).toISOString(), steps: CLEANUP_STEPS.length});
  writeJson(path, record);
  return record;
}

// ---- Command line (called by scripts/web-candidate.mjs) ---------------------------------------------------------

export async function runDeployCommand(command, deps = {}) {
  const root = deps.root || repositoryRoot();
  // The honest first refusal: nothing reads the target, the token or the API before the schema is pinned.
  requireEvidence('settings', deps.schema || EVIDENCE);
  const ctx = context(root, deps.env || process.env, deps);
  try {
    if (command === 'preflight') {
      const r = await runPreflight(ctx);
      ctx.log(`Preflight passed for project ${r.projectId}: Vercel Authentication on all deployments, no bypass, Trusted Sources default, Git disconnected, WAF denies ${r.deniedHosts.join(', ')}; ${r.liveDeployments} live deployments.`);
    } else if (command === 'anchor') {
      const r = await createAnchor(ctx);
      ctx.log(r.created ? `Production anchor ${r.anchor.deploymentId} created (placeholder only), sweep passed.` : `The production anchor ${r.anchor.deploymentId} is already current.`);
    } else if (command === 'sentinel') {
      const r = await deploySentinel(ctx);
      ctx.log(`Sentinel ${r.deploymentId} deployed (upload rehearsal: ${r.uploadRehearsal.files} files accepted) and refused anonymously in ${r.sweep.requests} requests.\nNow open https://${r.hosts[0]} in the dedicated profile and run node scripts/web-candidate.mjs sentinel-confirm.`);
    } else if (command === 'sentinel-confirm') {
      const r = await confirmSentinel(ctx);
      const {deployment, fileTree} = ctx.schema;
      const contentEvidencePinned = deployment.status === 'observed' && typeof fileTree.prefix === 'string' && fileTree.uidIsSha1 === true;
      ctx.log(`Positive control recorded; ${deletionText(r.deletion)}. ` + (contentEvidencePinned
        ? 'The positive control is valid for two hours.'
        : 'Content deployment remains blocked pending deployment and file-tree evidence.'));
    } else if (command === 'deploy') {
      const r = await deployCandidate(ctx);
      ctx.log(`Private web candidate ${r.commit} deployed as protected preview ${r.deploymentId}; postflight and anonymous sweep passed. Not a web release. Delete by ${r.deleteBy}.\nOpen it only in the dedicated profile: https://${r.hosts[0]}`);
    } else if (command === 'postflight') {
      const r = await runPostflight(ctx);
      ctx.log(`Postflight passed for ${r.deploymentId} (${r.commit.slice(0, 12)}).`);
    } else if (command === 'delete') {
      const r = await runDelete(ctx);
      for (const item of r.incidents) ctx.log(`incident ${item.id}: ${item.text}`);
      if (r.deletion) ctx.log(`${r.kind}: ${deletionText(r.deletion)}`);
      if ((r.deletion && !r.deletion.verified) || r.incidents.some(item => !item.verified) || openIncidents(ctx).length) return false;
      ctx.log('Next: Security > Recently Deleted Deployments lists it as restorable for up to 30 days (record that date); clean every test device (device-cleanup).');
    } else if (command === 'audit') {
      const r = await runAudit(ctx);
      ctx.log(r.deployments.map(row => `  ${row.id} ${row.kind} ${row.target} ${row.state} created ${row.createdAt}${row.deleteBy ? ' delete by ' + row.deleteBy : ''}`).join('\n') || '  no live deployments');
      ctx.log(r.flags.length ? 'AUDIT FLAGS:\n  ' + r.flags.join('\n  ') : 'Audit: nothing overdue, unknown or unexpectedly in production.');
      return !r.flags.length;
    } else if (command === 'device-cleanup') {
      const r = await deviceCleanup(ctx);
      ctx.log(`Device cleanup recorded (${r.deviceCleanup.length} devices) for ${r.commit.slice(0, 12)}.`);
    } else fail('unknown W3 command');
    return true;
  } catch (error) {
    if (error instanceof WebCandidateError) throw new WebCandidateError(ctx.redact(error.message));
    throw error;
  }
}

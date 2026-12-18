// Regression tests for private web candidate deployment tooling, step W3 (scripts/web-candidate-deploy.mjs,
// scripts/web-candidate-vercel-schema.mjs, scripts/web-candidate-evidence.mjs).
//   node scripts/test-web-candidate-deploy.mjs
// Nothing contacts Vercel or any other host. The Vercel API is an in-process mock transport that implements the
// documented endpoints; the Vercel CLI is a mock object (and, for the subprocess wrapper, a fake executable in a
// temporary directory); anonymous sweeps go to an in-process request function. Fixture responses follow the shapes
// documented in @vercel/sdk 1.28.76; they are not recordings of real responses.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {COMMANDS, W3_COMMANDS, WebCandidateError} from './web-candidate.mjs';
import {CONFIG_TEXT, MANIFEST, OUTPUT_DIR, SENTINEL_OUTPUT_DIR, SENTINEL_RECORD, inventory, sentinelBytes} from './web-candidate-package.mjs';
import * as deploy from './web-candidate-deploy.mjs';
import * as schemaModule from './web-candidate-vercel-schema.mjs';
import {DOCUMENTED_KEYS, matches, parseExpect, sanitize, wordKey} from './web-candidate-evidence.mjs';
import {firewallProjectKeyMatches, firewallProjectKeyProblem} from './web-candidate-identity.mjs';

const {ANCHOR_ID, ANCHOR_RECORD, ANCHOR_SHA256, AUDIT_LOG, DEPLOY_COMMANDS, INCIDENT_DIR, PREFLIGHT_RECORD, SENTINEL_DEPLOYMENT, TARGET_CONFIG, anchorDigest,
  assertArgs, createApi, createCli, deployArgs, deploymentRecordPath, runDeployCommand} = deploy;
const {CLI_VERSION, EVIDENCE, UNREPORTED_CONFIRMATIONS, checkAliases, checkDeleted, checkDeployment, checkDeploymentList, checkDomains, checkEnvs, checkFirewall,
  checkFirewallConfig, checkProject, compareFiles, flattenFiles, requireEvidence} = schemaModule;

const repo = spawnSync('git', ['rev-parse', '--show-toplevel'], {encoding: 'utf8'}).stdout.trim();
const anchorEnvironment = JSON.parse(readFileSync(join(repo, 'docs/release/vercel-evidence/production-anchor-2026-12-19-environment.json'), 'utf8'));
const cases = [];
const ok = label => cases.push(label);
const clone = value => JSON.parse(JSON.stringify(value));
const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const sha = (algorithm, data) => createHash(algorithm).update(data).digest('hex');
let refusals = 0;
const refuses = async (promise, pattern, label) => { refusals++; await assert.rejects(promise, error => error instanceof WebCandidateError && pattern.test(error.message), label); };
const throwsW = (fn, pattern, label) => { refusals++; return assert.throws(fn, error => error instanceof WebCandidateError && pattern.test(error.message), label); };

const TOKEN = 'test-token-0123456789-abcdefXYZ';
const PROJECT = 'prj_testproject0001';
const PROD = ['human-atlas-test.vercel.app'];
const TEAM = 'team_testaccount01';
// The firewall projectKey as observed live on 2026-12-16: the exact projectId, '#', six letters (test suffix).
const FIREWALL_KEY = `${PROJECT}#TestKy`;
const COMMIT = 'a'.repeat(40);
// The flow tests pin both groups and drop the fixed dashboard confirmations (they have their own test below).
const PINNED = {...EVIDENCE, dashboardConfirmations: [], settings: {status: 'observed', observedOn: '2026-12-15', pinnedBy: 'test fixture'},
  deployment: {status: 'observed', observedOn: '2026-12-15', pinnedBy: 'test fixture'}, fileTree: {prefix: '', uidIsSha1: true}};
const SETTINGS_ONLY = {...PINNED, deployment: EVIDENCE.deployment, fileTree: EVIDENCE.fileTree};

// ---- Static -----------------------------------------------------------------------------------------------------
{
  assert.equal(requireEvidence('settings').observedOn, '2026-12-17');
  assert.equal(EVIDENCE.deployment.status, 'documented');
  assert.deepEqual(EVIDENCE.fileTree, {prefix: null, uidIsSha1: null});
  throwsW(() => requireEvidence('deployment'), /documented API only/);
  throwsW(() => requireEvidence('settings', {...PINNED, settings: {status: 'observed', observedOn: 'today', pinnedBy: 'x'}}), /documented API only/);
  throwsW(() => requireEvidence('settings', {...PINNED, settings: {status: 'observed', observedOn: '2026-12-15', pinnedBy: ''}}), /documented API only/);
  assert.equal(CLI_VERSION, '69.2.0');
  assert.equal(anchorDigest(), ANCHOR_SHA256, 'the anchor placeholder is pinned');
  assert.deepEqual(W3_COMMANDS, DEPLOY_COMMANDS);
  assert.deepEqual(COMMANDS.slice(0, 8), ['install', 'fetch', 'verify', 'package', 'check-package', 'shape', 'sweep', 'sweep-sentinel']);
  // Code only: the comments name the forbidden helpers on purpose.
  const source = readFileSync(join(repo, 'scripts/web-candidate-deploy.mjs'), 'utf8').split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n');
  assert.doesNotMatch(source, /'(POST|PUT|PATCH)'/, 'the API client never writes settings');
  assert.doesNotMatch(source, /promote|redeploy|rollback|\/protection-bypass|shared-connect|_vercel_share=|VERCEL_AUTOMATION_BYPASS_SECRET|get_access_to_vercel_url|web_fetch_vercel_url|vercel curl/,
    'no promotion, bypass, share link or forbidden helper');
  assert.match(source, /FORBIDDEN_FLAGS = \['--verify', '--verify-path'/, '--verify (creates a bypass secret) is forbidden');
  const anchorFiles = Object.values(deploy.ANCHOR_FILES).join('');
  assert.doesNotMatch(anchorFiles, /atlas|anatomy|remedy|homeopath|Human/i, 'the anchor says nothing about the app');
  ok('static: settings observed, deployment and file tree unpinned, anchor placeholder pinned and neutral, no write/promote/bypass path, --verify forbidden');
}
{
  const cli = args => spawnSync(process.execPath, ['scripts/web-candidate.mjs', ...args], {cwd: repo, encoding: 'utf8', env: {PATH: process.env.PATH, HOME: process.env.HOME, VERCEL_TOKEN: TOKEN}});
  const unpinned = {...EVIDENCE, settings: {status: 'documented', observedOn: null, pinnedBy: null}};
  for (const command of DEPLOY_COMMANDS) {
    await refuses(runDeployCommand(command, {root: repo, schema: unpinned, get env() {
      assert.fail('an unpinned schema must refuse before accessing credentials or deployment context');
    }}), /documented API only/, command + ' refuses while settings are unpinned');
  }
  assert.equal(cli(['deploy', '--prod']).status, 2);
  assert.equal(cli(['preflight', 'prj_x']).status, 2);
  assert.equal(cli(['delete', 'dpl_x']).status, 2);
  ok('W3 refuses before creating a deployment context if settings are unpinned; CLI rejects arguments');
}

// ---- Evidence sanitizer -----------------------------------------------------------------------------------------
{
  const secret = 'Zq8bypassSecretValue1234567890ab';
  const out = JSON.stringify(sanitize({id: PROJECT, name: 'human-atlas', ssoProtection: {deploymentType: 'all'}, protectionBypass: {[secret]: {scope: 'automation-bypass', createdAt: 1, createdBy: 'usr'}},
    env: [{key: 'SECRET', value: TOKEN, type: 'encrypted'}], targets: {production: {id: 'dpl_abc123', url: 'x-y.vercel.app', meta: {atlasAnchor: 'abc'}}},
    trustedSources: {enableVercelCiSameRepository: false, projects: {prj_other: {label: 'other'}}}, inspectorUrl: 'https://vercel.com/team/p/abc',
    domains: Array.from({length: 9}, () => ({name: 'example.com'}))}));
  for (const leaked of [secret, TOKEN, 'human-atlas', 'prj_testproject0001', 'dpl_abc123', 'x-y', 'example.com', 'prj_other', 'abc'])
    assert.ok(!out.includes(leaked), 'sanitized output hides ' + leaked);
  assert.match(out, /"deploymentType":"all"/); assert.match(out, /"scope":"automation-bypass"/); assert.match(out, /"enableVercelCiSameRepository":false/);
  assert.match(out, /<prj_ id>/); assert.match(out, /<\*\.vercel\.app host>/); assert.match(out, /<6 more>/);
  const run = spawnSync(process.execPath, ['scripts/web-candidate-evidence.mjs', 'project'], {cwd: repo, input: 'not json ' + TOKEN, encoding: 'utf8'});
  assert.equal(run.status, 1); assert.doesNotMatch(run.stdout + run.stderr, new RegExp(TOKEN));
  assert.equal(spawnSync(process.execPath, ['scripts/web-candidate-evidence.mjs'], {cwd: repo, input: '{}', encoding: 'utf8'}).status, 2);
  const evidenceSource = readFileSync(join(repo, 'scripts/web-candidate-evidence.mjs'), 'utf8');
  assert.doesNotMatch(evidenceSource, /process\.env|https?\.request|fetch\(|readFileSync/, 'the sanitizer reads only standard input');
  ok('evidence sanitizer: hides bypass secret keys, tokens, ids, names, hosts and numbers; keeps enums and shape; never echoes bad input');
}

// ---- Fixtures (documented shapes) ---------------------------------------------------------------------------------
const goodProject = () => ({id: PROJECT, name: 'human-atlas', accountId: TEAM, alias: [], ssoProtection: {deploymentType: 'all'}, passwordProtection: null,
  trustedIps: null, optionsAllowlist: null, protectionBypass: {}, gitForkProtection: true, trustedSources: {enableVercelCiSameRepository: false},
  security: {firewallEnabled: true, firewallBypassIps: []}, skewProtectionAllowedDomains: [], env: [], directoryListing: false, protectedSourcemaps: true,
  oidcTokenConfig: {enabled: true, issuerMode: 'team'}, nodeVersion: '22.x', deploymentExpiration: {}, defaultResourceConfig: {}, resourceConfig: {}, targets: {}});
const P = {projectId: PROJECT, teamId: TEAM};
const envelope = active => ({active, draft: null, versions: []});
const goodFirewall = () => ({changes: [], firewallEnabled: true, id: 'waf_1', ips: [], ownerId: TEAM, projectKey: FIREWALL_KEY, updatedAt: '2026-12-16T00:00:00.000Z', version: 3,
  rules: [{id: 'r1', name: 'Deny production hostnames', active: true, valid: true, action: {mitigate: {action: 'deny'}}, conditionGroup: [{conditions: [{type: 'host', op: 'inc', value: [...PROD]}]}]}]});
const goodDomains = () => ({domains: PROD.map(name => ({name, apexName: 'vercel.app', projectId: PROJECT, verified: true})), pagination: {count: PROD.length, next: null, prev: null}});

{
  assert.ok(checkProject(goodProject(), P));
  assert.deepEqual(checkProject(goodProject(), P).unreported, [], 'every protection field reported: no extra dashboard confirmation');
  const bypassUnreported = {...goodProject(), security: {firewallEnabled: true}};
  assert.deepEqual(checkProject(bypassUnreported, P).unreported, [UNREPORTED_CONFIRMATIONS.security],
    'a security envelope without firewallBypassIps still needs a System Bypass confirmation');
  const bad = [
    ['ssoProtection missing', p => { delete p.ssoProtection; }, /ssoProtection.*must be an object/],
    ['ssoProtection null', p => { p.ssoProtection = null; }, /must be an object/],
    ['ssoProtection a string', p => { p.ssoProtection = 'all'; }, /must be an object/],
    ['Standard Protection', p => { p.ssoProtection.deploymentType = 'prod_deployment_urls_and_all_previews'; }, /not "all"/],
    ['previews only', p => { p.ssoProtection.deploymentType = 'preview'; }, /not "all"/],
    ['deploymentType missing', p => { p.ssoProtection = {}; }, /missing deploymentType/],
    ['deploymentType a number', p => { p.ssoProtection.deploymentType = 1; }, /not "all"/],
    ['undocumented ssoProtection field', p => { p.ssoProtection.bypassAll = true; }, /undocumented fields \(bypassAll\)/],
    ['undocumented project field', p => { p.newBypassFeature = {}; }, /undocumented fields \(newBypassFeature\)/],
    ['password protection', p => { p.passwordProtection = {deploymentType: 'all'}; }, /Password Protection/],
    ['trusted IPs', p => { p.trustedIps = {deploymentType: 'all', addresses: [{value: '1.2.3.4'}], protectionMode: 'additional'}; }, /Trusted IPs/],
    ['OPTIONS allowlist path', p => { p.optionsAllowlist = {paths: [{value: '/'}]}; }, /OPTIONS Allowlist/],
    ['OPTIONS allowlist malformed', p => { p.optionsAllowlist = {paths: 'all'}; }, /must be a list/],
    ['automation bypass secret', p => { p.protectionBypass = {Zq8bypassSecretValue1234567890ab: {scope: 'automation-bypass', createdAt: 1, createdBy: 'u'}}; }, /holds 1 bypass \(scopes: automation-bypass\)/],
    ['protectionBypass not an object', p => { p.protectionBypass = []; }, /must be an object/],
    ['WAF bypass IPs', p => { p.security.firewallBypassIps = ['1.2.3.4']; }, /firewallBypassIps/],
    ['Trusted Sources missing', p => { delete p.trustedSources; }, /trustedSources.*must be an object/],
    ['Trusted Sources null', p => { p.trustedSources = null; }, /must be an object/],
    ['Vercel CI same-repository not stored (default on)', p => { p.trustedSources = {}; }, /missing enableVercelCiSameRepository/],
    ['Vercel CI same-repository on', p => { p.trustedSources.enableVercelCiSameRepository = true; }, /not explicitly off/],
    ['Vercel CI same-repository as text', p => { p.trustedSources.enableVercelCiSameRepository = 'false'; }, /not explicitly off/],
    ['trusted OIDC provider', p => { p.trustedSources.oidcProviders = {x: [{}]}; }, /oidcProviders/],
    ['trusted project', p => { p.trustedSources.projects = {prj_other: {label: 'x'}}; }, /trusted projects/],
    ['undocumented Trusted Sources field', p => { p.trustedSources.external = true; }, /undocumented fields/],
    ['Git connected', p => { p.link = {type: 'github', deployHooks: [], org: 'baka-arch', productionBranch: 'main'}; }, /connected to a Git repository/],
    ['Git Fork Protection off', p => { p.gitForkProtection = false; }, /Fork Protection is off/],
    ['Git Fork Protection missing', p => { delete p.gitForkProtection; }, /gitForkProtection must be true or false/],
    ['project environment variable', p => { p.env = [{key: 'X', value: 'y', type: 'plain'}]; }, /project.env/],
    ['another project', p => { p.id = 'prj_other'; }, /another project/],
    ['skew protection domains', p => { p.skewProtectionAllowedDomains = ['x.example']; }, /skewProtectionAllowedDomains/],
    ['undocumented targets key', p => { p.targets = {canary: {}}; }, /undocumented fields/],
    ['team project without teamId configured', p => { p.accountId = TEAM; }, /set teamId in target.json/, {projectId: PROJECT, teamId: null}],
    ['another account', p => { p.accountId = 'team_other000001'; }, /another account/],
    ['accountId missing', p => { delete p.accountId; }, /accountId must be non-empty/],
    ['directory listing on', p => { p.directoryListing = true; }, /Directory Listing is on/],
    ['directory listing not reported', p => { delete p.directoryListing; }, /directoryListing must be true or false/],
    ['protected source maps off', p => { p.protectedSourcemaps = false; }, /Protected Source Maps is off/],
    ['protected source maps not reported', p => { delete p.protectedSourcemaps; }, /protectedSourcemaps must be true or false/],
    ['undocumented OIDC field', p => { p.oidcTokenConfig.audience = 'x'; }, /undocumented fields \(audience\)/],
    ['undocumented OIDC issuer', p => { p.oidcTokenConfig.issuerMode = 'custom'; }, /issuerMode has an undocumented value/],
    ['production target without readyState', p => { p.targets = {production: {id: 'dpl_x1', url: 'x-1.vercel.app'}}; }, /readyState must be non-empty/],
  ];
  for (const [label, mutate, pattern, opts = P] of bad) {
    const project = goodProject(); mutate(project);
    throwsW(() => checkProject(project, opts), pattern, label);
  }
  try { const p = goodProject(); p.protectionBypass = {Zq8bypassSecretValue1234567890ab: {scope: 'automation-bypass'}}; checkProject(p, P); }
  catch (error) { assert.doesNotMatch(error.message, /Zq8bypass/, 'a bypass secret is never printed'); }
  // Omitted protection fields are never read as "off": each becomes a dashboard confirmation for that run.
  const omitted = goodProject();
  for (const key of Object.keys(UNREPORTED_CONFIRMATIONS)) delete omitted[key];
  const result = checkProject(omitted, P);
  assert.deepEqual(result.unreported, Object.values(UNREPORTED_CONFIRMATIONS));
  assert.equal(result.snapshot.protectionBypass, 'not reported (dashboard confirmation)');
  const failed = goodProject(); failed.targets = {production: {id: 'dpl_err0001', url: 'x-e.vercel.app', readyState: 'ERROR'}};
  assert.deepEqual(checkProject(failed, P).production, {id: 'dpl_err0001', meta: {}, readyState: 'ERROR', url: 'x-e.vercel.app'});
  assert.equal(checkProject(failed, P).snapshot.productionState, 'ERROR');
  ok(`project schema: documented good shape passes; ${bad.length} missing, null, unknown, mistyped or bypass settings fail closed; omitted protection fields need dashboard confirmation; secrets never printed`);
}
{
  assert.ok(checkEnvs({envs: [], hiddenProductionEnvCount: 0}));
  assert.ok(checkEnvs({envs: [], hiddenProductionEnvCount: 0, pagination: {count: 0, next: null, prev: null}}));
  throwsW(() => checkEnvs({envs: []}), /does not report hiddenProductionEnvCount/);
  throwsW(() => checkEnvs({envs: [], hiddenProductionEnvCount: null}), /must be a number \(got null\)/);
  throwsW(() => checkEnvs({envs: [], hiddenProductionEnvCount: '0'}), /must be a number \(got string\)/);
  throwsW(() => checkEnvs({envs: [], hiddenProductionEnvCount: 1}), /hidden production/);
  throwsW(() => checkEnvs({envs: [], hiddenProductionEnvCount: 0, pagination: {next: 5}}), /more pages/);
  throwsW(() => checkEnvs({envs: [{key: 'A'}], hiddenProductionEnvCount: 0}), /1 environment variables/);
  throwsW(() => checkEnvs({}), /envs must be a list/);
  throwsW(() => checkEnvs({envs: [], hiddenProductionEnvCount: 2}), /hidden production/);
  throwsW(() => checkEnvs({envs: [], hiddenProductionEnvCount: 0, secrets: []}), /undocumented/);
  throwsW(() => checkEnvs([]), /must be an object/);
  ok('environment schema: none allowed; hiddenProductionEnvCount required and exactly 0; hidden, unknown or malformed fail');
}
{
  assert.deepEqual(checkDomains(goodDomains(), {projectId: PROJECT, productionHostnames: PROD}), {domains: PROD});
  const bad = [
    ['extra domain', d => d.domains.push({name: 'other.example', apexName: 'other.example', projectId: PROJECT, verified: true}), /differ/],
    ['missing domain', d => { d.domains = []; }, /differ/],
    ['branch domain', d => { d.domains[0].gitBranch = 'main'; }, /Git branch/],
    ['custom environment domain', d => { d.domains[0].customEnvironmentId = 'env_1'; }, /custom environment/],
    ['another project', d => { d.domains[0].projectId = 'prj_x'; }, /another project/],
    ['more pages', d => { d.pagination.next = 5; }, /more pages/],
    ['undocumented domain field', d => { d.domains[0].bypass = true; }, /undocumented/],
    ['domains missing', d => { delete d.domains; }, /must be a list/],
    ['domain not verified', d => { d.domains[0].verified = false; }, /not verified/],
    ['verified missing', d => { delete d.domains[0].verified; }, /missing verified/],
    ['redirecting domain', d => { d.domains[0].redirect = 'elsewhere.example'; }, /redirects elsewhere/],
    ['redirect status code', d => { d.domains[0].redirectStatusCode = 308; }, /redirect status code/],
    ['pagination malformed', d => { d.pagination = 'none'; }, /pagination must be an object/],
  ];
  for (const [label, mutate, pattern] of bad) { const d = goodDomains(); mutate(d); throwsW(() => checkDomains(d, {projectId: PROJECT, productionHostnames: PROD}), pattern, label); }
  ok(`domain schema: exactly the configured production hostnames; ${bad.length} deviations fail`);
}
{
  assert.ok(checkFirewall(envelope(goodFirewall()), {projectId: PROJECT, firewallProjectKey: FIREWALL_KEY, productionHostnames: PROD, teamId: TEAM}));
  const eq = goodFirewall(); eq.rules[0].conditionGroup = [{conditions: [{type: 'host', op: 'eq', value: PROD[0]}]}];
  assert.ok(checkFirewallConfig(eq, {projectId: PROJECT, firewallProjectKey: FIREWALL_KEY, productionHostnames: PROD, teamId: TEAM}), 'eq on one hostname per group passes');
  // GET /v1/security/firewall/config envelope (observed 2026-12-16 as all empty).
  const envelopes = [
    ['observed empty configuration', {active: null, draft: null, versions: []}, /no published firewall configuration \(active is null\)/],
    ['unpublished draft only', {active: null, draft: goodFirewall(), versions: []}, /active is null/],
    ['published rule plus pending draft', {active: goodFirewall(), draft: goodFirewall(), versions: []}, /unpublished changes/],
    ['active missing', {draft: null, versions: []}, /missing active/],
    ['versions missing', {active: goodFirewall(), draft: null}, /missing versions/],
    ['versions malformed', {active: goodFirewall(), draft: null, versions: {}}, /versions must be a list/],
    ['undocumented envelope field', {...envelope(goodFirewall()), bypass: true}, /undocumented fields \(bypass\)/],
    ['active not an object', {active: [], draft: null, versions: []}, /must be an object/],
    ['old /active body at the new path', goodFirewall(), /undocumented fields/],
  ];
  for (const [label, body, pattern] of envelopes) throwsW(() => checkFirewall(clone(body), {projectId: PROJECT, firewallProjectKey: FIREWALL_KEY, productionHostnames: PROD, teamId: TEAM}), pattern, label);
  const bad = [
    ['firewall disabled', f => { f.firewallEnabled = false; }, /disabled/],
    ['firewall flag missing', f => { delete f.firewallEnabled; }, /missing firewallEnabled/],
    ['no rule', f => { f.rules = []; }, /no active, valid WAF Deny rule/],
    ['rule inactive', f => { f.rules[0].active = false; }, /no active, valid/],
    ['rule invalid', f => { f.rules[0].valid = false; f.rules[0].validationErrors = ['x']; }, /no active, valid/],
    ['challenge instead of deny', f => { f.rules[0].action.mitigate.action = 'challenge'; }, /no active, valid/],
    ['log only', f => { f.rules[0].action.mitigate.action = 'log'; }, /no active, valid/],
    ['negated host', f => { f.rules[0].conditionGroup[0].conditions[0].neg = true; }, /no active, valid/],
    ['regular expression host', f => { f.rules[0].conditionGroup[0].conditions[0].op = 're'; }, /no active, valid/],
    ['path condition', f => { f.rules[0].conditionGroup[0].conditions[0].type = 'path'; }, /no active, valid/],
    ['extra narrowing condition', f => { f.rules[0].conditionGroup[0].conditions.push({type: 'path', op: 'pre', value: '/x'}); }, /no active, valid/],
    ['another hostname only', f => { f.rules[0].conditionGroup[0].conditions[0].value = ['other.vercel.app']; }, /no active, valid/],
    ['bypass rule', f => { f.rules.push({id: 'r2', name: 'allow', active: true, valid: true, action: {mitigate: {action: 'bypass'}}, conditionGroup: []}); }, /bypasses the firewall/],
    ['IP bypass', f => { f.ips = [{action: 'bypass', hostname: '*', id: 'i', ip: '1.2.3.4'}]; }, /not deny/],
    ['undocumented rule field', f => { f.rules[0].priority = 1; }, /undocumented/],
    ['undocumented firewall field', f => { f.bypassAll = true; }, /undocumented/],
    ['rules not a list', f => { f.rules = {}; }, /must be a list/],
  ];
  for (const [label, mutate, pattern] of bad) { const f = goodFirewall(); mutate(f); throwsW(() => checkFirewall(envelope(f), {projectId: PROJECT, firewallProjectKey: FIREWALL_KEY, productionHostnames: PROD, teamId: TEAM}), pattern, label); }
  ok(`WAF schema: config envelope with a published configuration and no draft (${envelopes.length} envelope cases, the observed empty one included); active valid host-only Deny for every production hostname; ${bad.length} weaker or bypassing configurations fail`);
}
const listItem = (over = {}) => ({uid: 'dpl_list0001', url: 'x-1.vercel.app', projectId: PROJECT, readyState: 'READY', createdAt: 1, created: 1, name: 'p', type: 'LAMBDAS', creator: {}, team: {}, inspectorUrl: null, ownerId: 'o', ...over});
{
  const items = checkDeploymentList({deployments: [listItem({meta: {atlasCandidate: 'abc'}, target: 'production'})], pagination: {count: 1, next: null, prev: null}}, {projectId: PROJECT});
  assert.equal(items[0].target, 'production'); assert.equal(items[0].meta.atlasCandidate, 'abc');
  throwsW(() => checkDeploymentList({deployments: [listItem({projectId: 'prj_x'})], pagination: {next: null}}, {projectId: PROJECT}), /another project/);
  throwsW(() => checkDeploymentList({deployments: [listItem({readyState: 'LIVE'})], pagination: {next: null}}, {projectId: PROJECT}), /undocumented/);
  throwsW(() => checkDeploymentList({deployments: [listItem({target: 'canary'})], pagination: {next: null}}, {projectId: PROJECT}), /undocumented/);
  throwsW(() => checkDeploymentList({deployments: [listItem({secret: 1})], pagination: {next: null}}, {projectId: PROJECT}), /undocumented fields/);
  throwsW(() => checkDeploymentList({deployments: []}, {projectId: PROJECT}), /missing pagination/);
  const observed = listItem({id: 'dpl_list0001', ownerId: TEAM, team: {id: TEAM}, target: 'production', readyState: 'ERROR', aliasAssigned: null, isRollbackCandidate: false});
  assert.equal(checkDeploymentList({deployments: [observed], pagination: {count: 1, next: null, prev: null}}, P)[0].readyState, 'ERROR');
  throwsW(() => checkDeploymentList({deployments: [{...observed, id: 'dpl_other0001'}], pagination: {next: null}}, P), /different id and uid/);
  throwsW(() => checkDeploymentList({deployments: [{...observed, ownerId: 'team_other000001'}], pagination: {next: null}}, P), /another account/);
  throwsW(() => checkDeploymentList({deployments: [{...observed, team: {id: 'team_other000001'}}], pagination: {next: null}}, P), /another team/);
  ok('deployment list schema: documented fields only, own project and team, id equals uid, documented states and targets');
}

const deploymentFixture = (over = {}) => ({id: 'dpl_cand0001', url: 'atlas-c1.vercel.app', projectId: PROJECT, readyState: 'READY', public: false, prebuilt: true,
  target: null, meta: {atlasCandidate: 'aaaaaaaaaaaa'}, alias: [], automaticAliases: ['atlas-git-x.vercel.app'], inspectorUrl: 'https://vercel.com/o/p/abc',
  name: 'p', createdAt: 1, ...over});
{
  const expect = {projectId: PROJECT, kind: 'candidate', meta: {atlasCandidate: 'aaaaaaaaaaaa'}, productionHostnames: PROD};
  assert.deepEqual(checkDeployment(deploymentFixture(), expect).hosts, ['atlas-c1.vercel.app', 'atlas-git-x.vercel.app']);
  const bad = [
    ['production target', {target: 'production'}, /target production, not preview/],
    ['staging target', {target: 'staging'}, /target staging/],
    ['production alias assigned', {alias: [PROD[0]]}, /holds the production hostname/],
    ['custom domain alias', {alias: ['atlas.example.com']}, /not a generated vercel.app URL/],
    ['user alias', {userAliases: ['x.vercel.app']}, /userAliases/],
    ['promoted substate', {readySubstate: 'PROMOTED'}, /substate PROMOTED/],
    ['public source', {public: true}, /public/],
    ['public missing', {public: undefined}, /public/],
    ['remote build', {prebuilt: false}, /prebuilt/],
    ['not ready', {readyState: 'BUILDING'}, /BUILDING, not READY/],
    ['functions', {functions: {'api/x': {}}}, /functions/],
    ['environment', {env: ['SECRET']}, /environment/],
    ['Git source', {gitSource: {type: 'github'}}, /gitSource/],
    ['metadata differs', {meta: {atlasCandidate: 'bbbbbbbbbbbb'}}, /metadata differs/],
    ['extra metadata', {meta: {atlasCandidate: 'aaaaaaaaaaaa', x: 'y'}}, /metadata differs/],
    ['another project', {projectId: 'prj_x'}, /another project/],
    ['undocumented field', {bypassToken: 'x'}, /undocumented fields/],
    ['foreign inspector URL', {inspectorUrl: 'https://evil.example/x'}, /inspectorUrl/],
  ];
  for (const [label, over, pattern] of bad) throwsW(() => checkDeployment(JSON.parse(JSON.stringify(deploymentFixture(over))), expect), pattern, label);
  throwsW(() => checkDeployment(deploymentFixture({target: null, meta: {atlasAnchor: 'x'}}), {...expect, kind: 'anchor', meta: {atlasAnchor: 'x'}}), /anchor deployment has target preview/);
  throwsW(() => checkDeployment(deploymentFixture({target: 'production', meta: {atlasAnchor: 'x'}}), {...expect, kind: 'anchor', meta: {atlasAnchor: 'x'}}), /does not hold the production hostnames/);
  assert.ok(checkDeployment(deploymentFixture({target: 'production', meta: {atlasAnchor: 'x'}, alias: [...PROD]}), {...expect, kind: 'anchor', meta: {atlasAnchor: 'x'}}));
  ok(`deployment schema: preview identity, metadata, environment and aliases; ${bad.length + 2} deviations (production alias, promotion, public, remote build...) fail`);
}
{
  const expect = {projectId: PROJECT, kind: 'anchor', meta: {atlasAnchor: 'aaaaaaaaaaaa', atlasRun: '0000000000000001'}, productionHostnames: PROD};
  // The BAKA environment entries and Git metadata remain unresolved, even with this build descriptor.
  const buildRecord = {id: 'bld_fixture', entrypoint: '.', readyState: 'READY', output: [], createdAt: 1, readyStateAt: 2};
  const anchor = deploymentFixture({target: 'production', meta: expect.meta, alias: PROD, readySubstate: 'PROMOTED', isInstantStatic: true,
    type: 'LAMBDAS', functions: null, routes: null, lambdas: [buildRecord], env: [], build: {env: []}});
  assert.ok(checkDeployment(anchor, expect));
  assert.ok(checkDeployment({...anchor, lambdas: [{id: 'bld_fixture', entrypoint: '.', readyState: 'READY', output: []}]}, expect));
  const bad = [
    ['not instant static', {isInstantStatic: false}, /deployment.lambdas/],
    ['instant static missing', {isInstantStatic: undefined}, /deployment.lambdas/],
    ['wrong deployment type', {type: 'STATIC'}, /deployment.lambdas/],
    ['not promoted', {readySubstate: 'STAGED'}, /deployment.lambdas/],
    ['multiple build records', {lambdas: [buildRecord, buildRecord]}, /deployment.lambdas/],
    ['not a build list', {lambdas: {}}, /deployment.lambdas/],
    ['function output', {lambdas: [{...buildRecord, output: [{path: '/api/x', functionName: 'x'}]}]}, /no function outputs/],
    ['unreported output', {lambdas: [{...buildRecord, output: undefined}]}, /output/],
    ['other entrypoint', {lambdas: [{...buildRecord, entrypoint: 'api/x.js'}]}, /root build record/],
    ['runtime property', {lambdas: [{...buildRecord, runtime: 'nodejs'}]}, /undocumented fields \(runtime\)/],
    ['invalid timestamp', {lambdas: [{...buildRecord, readyStateAt: 'now'}]}, /timestamp/],
    ['root not ready', {lambdas: [{...buildRecord, readyState: 'BUILDING'}]}, /READY root/],
    ['functions', {functions: {x: {}}}, /deployment.functions/],
    ['functions omitted', {functions: undefined}, /deployment.lambdas/],
    ['routes', {routes: [{src: '/api', dest: '/api'}]}, /deployment.lambdas/],
    ['services', {services: {x: {}}}, /deployment.services/],
    ['builders', {builds: [{use: 'some-builder'}]}, /deployment.builds/],
    ['runtime environment count alone', {env: Array.from({length: 31}, (_, index) => 'UNREVIEWED_' + index)}, /deployment.env .*nonempty/],
    ['build environment count alone', {build: {env: Array.from({length: 140}, (_, index) => 'UNREVIEWED_' + index)}}, /deployment.build.env .*nonempty/],
    ['unknown build fields', {build: {env: [], extra: true}}, /deployment.build has undocumented/],
    ['automatically attached Git metadata', {meta: {...expect.meta, githubCommitSha: 'f'.repeat(40)}}, /metadata differs/],
    ['linked Git source', {gitSource: {type: 'github'}}, /deployment.gitSource/],
  ];
  for (const [label, over, pattern] of bad)
    throwsW(() => checkDeployment({...anchor, ...over}, expect), pattern, label);
  for (const kind of ['sentinel', 'candidate'])
    throwsW(() => checkDeployment({...anchor, target: null}, {...expect, kind}), /deployment.lambdas/, kind + ' has no unverified exception');
  ok(`BAKA anchor shape: SDK static build descriptor only; ${bad.length + 2} unsupported or executable variants fail, including environment counts and Git metadata`);
}
{
  const expect = {projectId: PROJECT, kind: 'candidate', meta: {atlasCandidate: 'aaaaaaaaaaaa'}, productionHostnames: PROD};
  assert.ok(checkDeployment(deploymentFixture({env: [], build: {env: []}}), expect));
  const bad = [
    [['VERCEL_URL'], /is nonempty \(1 unreviewed names\)/],
    [['VERCEL_OIDC_TOKEN'], /is nonempty \(1 unreviewed names\)/],
    [['VERCEL_UNDOCUMENTED_PREFIX_FIXTURE'], /nonempty/],
    [['SECRET=do-not-log'], /malformed entry at index 0/],
    [['NAME='], /malformed entry/],
    [['NAME\n'], /malformed entry/],
    [[' NAME'], /malformed entry/],
    [['not-a-name'], /malformed entry/],
    [[42], /malformed entry/],
    [[{name: 'SECRET', value: 'do-not-log'}], /malformed entry/],
    [['NAME', 'NAME'], /duplicate name at index 1/],
    [{NAME: 'do-not-log'}, /must be a list/],
  ];
  for (const [names, reason] of bad) for (const [over, scope] of [
    [{env: names, build: {env: []}}, 'deployment.env (environment variables)'],
    [{env: [], build: {env: names}}, 'deployment.build.env (build environment variables)'],
  ]) {
    assert.throws(() => checkDeployment(deploymentFixture(over), expect), error =>
      error instanceof WebCandidateError && error.message.startsWith(scope) && reason.test(error.message) &&
      !/do-not-log|VERCEL_UNDOCUMENTED_PREFIX_FIXTURE|\bSECRET\b/.test(error.message));
  }
  throwsW(() => checkDeployment(deploymentFixture({env: ['SAME_NAME'], build: {env: ['SAME_NAME']}}), expect),
    /deployment\.env .*nonempty \(1 unreviewed names\); deployment\.build\.env .*nonempty \(1 unreviewed names\)/,
    'the same name in separate scopes is not a per-scope duplicate, and neither scope passes');
  throwsW(() => checkDeployment(deploymentFixture({env: ['VERCEL_URL'], build: {env: ['NAME=do-not-log']}}), expect),
    /^deployment\.build\.env .*malformed/, 'runtime counts cannot hide a malformed build entry');
  assert.deepEqual(Object.keys(anchorEnvironment), ['runtime', 'build']);
  for (const [scope, count] of [['runtime', 31], ['build', 140]]) {
    const names = anchorEnvironment[scope];
    assert.equal(names.length, count);
    assert.equal(new Set(names).size, count);
    assert.ok(names.every(name => typeof name === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)));
  }
  for (const [runtime, build] of [
    [anchorEnvironment.runtime, anchorEnvironment.build],
    [[...anchorEnvironment.runtime.slice(1), 'VERCEL_UNKNOWN_RUNTIME_FIXTURE'], anchorEnvironment.build],
    [anchorEnvironment.runtime, [...anchorEnvironment.build.slice(1), 'VERCEL_UNKNOWN_BUILD_FIXTURE']],
  ])
    throwsW(() => checkDeployment(deploymentFixture({env: runtime, build: {env: build}}), expect),
      /deployment\.env .*nonempty \(31 unreviewed names\); deployment\.build\.env .*nonempty \(140 unreviewed names\)/,
      'the exact captured names and same-count substitutions all remain blocked');
  ok('BAKA environment schema: reviewed scopes remain empty; both reject unreviewed bare names, prefixes, assignments, wrong types and duplicates with names and values kept private');
}
{
  assert.deepEqual(checkAliases({aliases: [{alias: 'a.vercel.app', uid: 'u', created: '2026-12-15T00:00:00Z'}]}), ['a.vercel.app']);
  for (const scope of ['shareable-link', 'user', 'email_invite', 'alias-protection-override'])
    throwsW(() => checkAliases({aliases: [{alias: 'a.vercel.app', uid: 'u', protectionBypass: {SECRETSHARE123456789012: {scope, createdAt: 1}}}]}), new RegExp(`scopes: ${scope}`), scope);
  throwsW(() => checkAliases({aliases: [{alias: 'a.vercel.app', uid: 'u', redirect: 'https://x.example'}]}), /redirects/);
  throwsW(() => checkAliases({aliases: [{alias: 'a.vercel.app', uid: 'u', bypass: 1}]}), /undocumented/);
  throwsW(() => checkAliases({}), /missing aliases/);
  ok('alias schema: Shareable Links, access grants, invites and protection exceptions fail');
}
{
  const tree = [{name: 'index.html', type: 'file', uid: 'a1', mode: 0}, {name: 'assets', type: 'directory', mode: 0, children: [{name: 'x.js', type: 'file', uid: 'b2', mode: 0}]}];
  assert.deepEqual(flattenFiles(tree, {prefix: ''}), [{path: 'assets/x.js', uid: 'b2'}, {path: 'index.html', uid: 'a1'}]);
  assert.deepEqual(flattenFiles([{name: 'out', type: 'directory', mode: 0, children: tree}], {prefix: 'out'}).map(e => e.path), ['assets/x.js', 'index.html']);
  throwsW(() => flattenFiles(tree, {prefix: null}), /not pinned/);
  throwsW(() => flattenFiles(tree, {prefix: 'out'}), /outside out\//);
  for (const kind of ['lambda', 'middleware', 'symlink', 'invalid']) throwsW(() => flattenFiles([{name: 'x', type: kind, mode: 0}], {prefix: ''}), new RegExp(`holds a ${kind}`), kind);
  throwsW(() => flattenFiles([{name: '../x', type: 'file', uid: 'u', mode: 0}], {prefix: ''}), /unsafe name/);
  const local = [{path: 'assets/x.js', sha1: 'b2'}, {path: 'index.html', sha1: 'a1'}];
  assert.deepEqual(compareFiles(flattenFiles(tree, {prefix: ''}), local, {uidIsSha1: true}), {files: 2, contentCompared: true});
  throwsW(() => compareFiles([{path: 'index.html', uid: 'a1'}], local, {uidIsSha1: true}), /missing file assets\/x.js/);
  throwsW(() => compareFiles([...flattenFiles(tree, {prefix: ''}), {path: 'extra.js', uid: 'c'}], local, {uidIsSha1: true}), /unexpected file extra.js/);
  throwsW(() => compareFiles([{path: 'assets/x.js', uid: 'zz'}, {path: 'index.html', uid: 'a1'}], local, {uidIsSha1: true}), /different content assets\/x.js/);
  assert.ok(checkDeleted({state: 'DELETED', uid: 'dpl_1'}, 'dpl_1'));
  throwsW(() => checkDeleted({state: 'READY', uid: 'dpl_1'}, 'dpl_1'), /did not confirm/);
  throwsW(() => checkDeleted({state: 'DELETED', uid: 'dpl_2'}, 'dpl_1'), /did not confirm/);
  throwsW(() => checkDeleted({state: 'DELETED'}, 'dpl_1'), /missing uid/);
  ok('file tree and deletion schema: static files only, exact inventory and content, confirmed deletion');
}

{
  const root = mkdtempSync(join(tmpdir(), 'atlas-file-evidence-'));
  const staged = join(root, 'output');
  const response = join(root, 'files.json');
  const contents = {config: CONFIG_TEXT, index: '<title>fixture</title>', asset: 'asset fixture'};
  const file = (name, content) => ({name, type: 'file', mode: 0, uid: sha('sha1', content)});
  const directory = (name, children) => ({name, type: 'directory', mode: 0, children});
  const config = file('config.json', contents.config);
  const staticTree = directory('static', [file('index.html', contents.index), directory('assets', [file('x.js', contents.asset)])]);
  const flat = [config, staticTree];
  const nested = [directory('.vercel', [directory('output', flat)])];
  const run = tree => {
    writeFileSync(response, JSON.stringify(tree));
    return spawnSync(process.execPath, ['scripts/web-candidate-file-evidence.mjs', response, staged], {cwd: repo, encoding: 'utf8'});
  };
  try {
    mkdirSync(join(staged, 'static/assets'), {recursive: true});
    writeFileSync(join(staged, 'config.json'), contents.config);
    writeFileSync(join(staged, 'static/index.html'), contents.index);
    writeFileSync(join(staged, 'static/assets/x.js'), contents.asset);
    const wrapped = [directory('src', nested)];
    for (const [tree, prefix] of [[flat, ''], [nested, '.vercel/output'], [wrapped, 'src/.vercel/output']]) {
      const result = run(tree);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), {remoteFiles: 3, stagedFiles: 3, matches: [{prefix, files: 3, uidEqualsSha1: true}]});
    }
    for (const [label, tree] of [
      ['missing config', [staticTree]],
      ['unexpected root file', [...nested, file('PRIVATE_EXTRA', 'extra')]],
      ['unexpected file alongside config', [...flat, file('PRIVATE_EXTRA', 'extra')]],
      ['unexpected wrapper sibling', [directory('.vercel', [directory('output', flat), directory('PRIVATE_EXTRA', [])])]],
      ['unexpected empty directory inside output', [...flat, directory('PRIVATE_EXTRA', [])]],
      ['duplicate config', [...flat, config]],
      ['duplicate wrapper', [...nested, ...nested]],
      ['file with nested entries', [{...config, children: [file('PRIVATE_EXTRA', 'extra')]}, staticTree]],
      ['executable node', [...flat, {name: 'PRIVATE_EXTRA', type: 'lambda', mode: 0}]],
    ]) {
      const result = run(tree);
      assert.equal(result.status, 1, label);
      assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE_EXTRA/, label + ': unexpected remote paths stay private');
    }
    const changedConfig = run([{...config, uid: '0'.repeat(40)}, staticTree]);
    assert.equal(changedConfig.status, 1);
    assert.deepEqual(JSON.parse(changedConfig.stdout).matches, [{prefix: '', files: 3, uidEqualsSha1: false}]);
    const changedStatic = run([config, directory('static', [file('index.html', 'different'), staticTree.children[1]])]);
    assert.equal(changedStatic.status, 1);
    assert.equal(JSON.parse(changedStatic.stdout).matches[0].uidEqualsSha1, false);
    writeFileSync(join(staged, 'config.json'), 'changed configuration');
    assert.equal(run(flat).status, 1);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
  ok('read-only file evidence: exact full staged output and SHA-1s at root or under a wrapper; missing config, extras, duplicate paths, executable nodes and changed bytes fail');
}

// ---- API client -------------------------------------------------------------------------------------------------
{
  const calls = [];
  const transport = async request => { calls.push(request); return {status: 200, headers: {}, body: Buffer.from('{"ok":true}')}; };
  const api = createApi({token: TOKEN, teamId: 'team_abc1', transport});
  assert.deepEqual((await api('GET', `/v9/projects/${PROJECT}`)).json, {ok: true});
  assert.equal(calls[0].headers.Authorization, 'Bearer ' + TOKEN);
  assert.match(calls[0].url, /^https:\/\/api\.vercel\.com\/v9\/projects\/prj_testproject0001\?teamId=team_abc1$/);
  for (const [method, path] of [['POST', '/v13/deployments'], ['PATCH', `/v9/projects/${PROJECT}`], ['DELETE', `/v9/projects/${PROJECT}`], ['PUT', '/v1/security/firewall/config'],
    ['GET', `/v1/projects/${PROJECT}/protection-bypass`], ['GET', `/v10/projects/${PROJECT}/promote/dpl_x`], ['GET', '/v13/deployments/evil.example.com'], ['DELETE', '/v13/deployments/x.vercel.app'], ['GET', '/v2/user']])
    await refuses(api(method, path), /refusing/, `${method} ${path}`);
  assert.equal(calls.length, 1, 'refused calls never reach the transport');
  for (const [response, pattern] of [[{status: 403, body: Buffer.from('{}')}, /returned 403 \(token/], [{status: 500, body: Buffer.from('{}')}, /returned 500/], [{status: 307, headers: {location: 'https://x'}, body: Buffer.alloc(0)}, /returned 307/],
    [{status: 200, body: Buffer.from('<html>')}, /not JSON/], [{error: 'ECONNRESET'}, /failed: ECONNRESET/]]) {
    const failing = createApi({token: TOKEN, transport: async () => response});
    await refuses(failing('GET', `/v9/projects/${PROJECT}`), pattern, String(response.status || response.error));
  }
  assert.equal((await createApi({token: TOKEN, transport: async () => ({status: 404, body: Buffer.alloc(0)})})('GET', '/v13/deployments/dpl_abc123', {accept: [200, 404]})).status, 404);
  ok('API client: only listed read endpoints and one deletion; errors, redirects, non-JSON and transport failures stop the run');
}

// Reconstructed from the maintainer's combined BAKA output. The 69.2.0 native package
// also uses a padded, colon-free label in its stderr progress printer.
function bakaAnchorRows(url, alias = PROD[0]) {
  return [
    'Inspect: https://vercel.com/test-team/test-project/dpl_placeholder',
    `Production: ${url}`,
    `Production: ${url}`,
    'Completing…',
    `Aliased: https://${alias}`,
  ].join('\n');
}

// ---- CLI arguments and subprocess wrapper -----------------------------------------------------------------------
{
  const base = {dir: '/x/.web-candidate/package', projectId: PROJECT, teamId: null, meta: {atlasCandidate: 'aaaaaaaaaaaa'}};
  assert.deepEqual(deployArgs('candidate', base), ['deploy', '/x/.web-candidate/package', '--prebuilt', '--environment', 'preview', '--project', PROJECT, '--meta', 'atlasCandidate=aaaaaaaaaaaa', '--non-interactive']);
  assert.deepEqual(deployArgs('anchor', {...base, teamId: 'team_1', meta: {atlasAnchor: 'x'}}).slice(2, 4), ['--prebuilt', '--prod']);
  for (const [kind, args, pattern] of [
    ['candidate', ['deploy', 'd', '--prebuilt', '--prod', '--non-interactive'], /preview only/],
    ['candidate', ['deploy', 'd', '--prebuilt', '--environment', 'production', '--non-interactive'], /preview only/],
    ['candidate', ['deploy', 'd', '--prebuilt', '--environment=production', '--environment', 'preview', '--non-interactive'], /preview only/],
    ['sentinel', ['deploy', 'd', '--prebuilt', '--non-interactive'], /preview only/],
    ['anchor', ['deploy', 'd', '--prebuilt', '--environment', 'preview', '--non-interactive'], /production only/],
    ['candidate', ['deploy', 'd', '--prebuilt', '--environment', 'preview', '--verify', '--non-interactive'], /forbidden/],
    ['candidate', ['deploy', 'd', '--prebuilt', '--environment', 'preview', '--env', 'A=1', '--non-interactive'], /forbidden/],
    ['candidate', ['deploy', 'd', '--prebuilt', '--environment', 'preview', '--create-if-missing', '--non-interactive'], /forbidden/],
    ['candidate', ['deploy', 'd', '--environment', 'preview', '--non-interactive'], /prebuilt/],
    ['candidate', ['deploy', 'd', '--prebuilt', '--environment', 'preview'], /non-interactive/],
    ['candidate', ['deploy', 'd', '--prebuilt', '--environment', 'preview', '--non-interactive', '--token', 'x'], /runner only/],
    ['candidate', ['redeploy', 'd', '--prebuilt', '--non-interactive'], /prebuilt deploy/],
  ]) throwsW(() => assertArgs(kind, args), pattern, args.join(' '));
  throwsW(() => deployArgs('promote', base), /unknown deployment kind/);

  const bin = mkdtempSync(join(tmpdir(), 'atlas-fake-vercel-'));
  const fake = join(bin, 'vercel');
  const log = join(bin, 'log.json');
  assert.equal(spawnSync('git', ['init', '-q', bin]).status, 0);
  assert.equal(spawnSync('git', ['-C', bin, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    'commit', '--allow-empty', '-qm', 'git metadata fixture']).status, 0);
  const gitProbe = ['rev-parse', '--show-toplevel', '--abbrev-ref', 'HEAD'];
  assert.equal(spawnSync('git', gitProbe, {cwd: bin}).status, 0, 'the CLI cwd normally discovers Git metadata');
  writeFileSync(fake, `#!${process.execPath}\nconst fs=require('fs');const a=process.argv.slice(2);const mode=fs.readFileSync(${JSON.stringify(join(bin, 'mode'))},'utf8');\n` +
    `if(a[0]==='--version'){console.log(mode==='old'?'Vercel CLI 48.1.0':'Vercel CLI ${CLI_VERSION}');process.exit(0);}\n` +
    `const gitStatus=require('child_process').spawnSync('git',${JSON.stringify(gitProbe)}).status;\n` +
    `fs.writeFileSync(${JSON.stringify(log)},JSON.stringify({args:a,env:Object.keys(process.env).sort(),gitDir:process.env.GIT_DIR,gitStatus,cwd:process.cwd()}));\n` +
    `if(mode==='fail'){console.error('Error: upload too large, token '+a[a.length-1]);process.exit(1);}\n` +
    `if(mode==='two'){console.log('https://a-1.vercel.app\\nhttps://b-2.vercel.app');process.exit(0);}\n` +
    `console.log('Vercel CLI ${CLI_VERSION}\\nhttps://atlas-c1.vercel.app');console.error('Inspect: https://vercel.com/o/p/x token='+a[a.length-1]);`, 'utf8');
  chmodSync(fake, 0o755);
  const setMode = mode => writeFileSync(join(bin, 'mode'), mode);
  const cli = createCli({token: TOKEN, cliPath: fake, env: {PATH: process.env.PATH, HOME: '/tmp', VERCEL_ORG_ID: 'x', HTTPS_PROXY: 'http://proxy', VERCEL_AUTOMATION_BYPASS_SECRET: 's'}});
  setMode('ok');
  assert.equal(cli.version(), CLI_VERSION);
  const out = cli.deploy('candidate', base, bin);
  assert.equal(out.url, 'https://atlas-c1.vercel.app');
  const seen = JSON.parse(readFileSync(log, 'utf8'));
  assert.deepEqual(seen.args.slice(-2), ['--token', TOKEN], 'token passed only as the documented option');
  assert.deepEqual(seen.args.slice(0, -2), deployArgs('candidate', base));
  for (const name of ['VERCEL_ORG_ID', 'HTTPS_PROXY', 'VERCEL_AUTOMATION_BYPASS_SECRET', 'VERCEL_TOKEN']) assert.ok(!seen.env.includes(name), 'the CLI does not inherit ' + name);
  assert.equal(seen.gitDir, join(bin, '.vercel', 'atlas-git-disabled'));
  assert.equal(seen.gitStatus, 128, 'CLI Git probe cannot discover a commit in the staging checkout');
  mkdirSync(seen.gitDir, {recursive: true});
  throwsW(() => cli.deploy('candidate', base, bin), /reserved path for disabling Git discovery already exists/);
  rmSync(seen.gitDir, {recursive: true});
  assert.doesNotMatch(out.stdout + out.stderr, new RegExp(TOKEN), 'CLI output is redacted');
  assert.match(out.stderr, /token=<redacted>/);
  setMode('old');
  throwsW(() => cli.version(), /must be version 69\.2\.0/);
  setMode('fail');
  const failed = cli.deploy('candidate', base, bin);
  assert.equal(failed.url, null); assert.doesNotMatch(failed.stderr, new RegExp(TOKEN));
  setMode('two');
  assert.equal(cli.deploy('candidate', base, bin).url, null, 'two URLs are ambiguous');
  rmSync(bin, {recursive: true, force: true});

  const url = 'https://atlas-anchor-x1.vercel.app';
  const otherUrl = 'https://atlas-other-x2.vercel.app';
  const productionAlias = 'https://' + PROD[0];
  const observed = bakaAnchorRows(url);
  const padded = observed.replace(/^(\w+): /gm, (_, label) => '  ' + label.padEnd(16));
  const cases = [
    ['anchor progress on stderr, repeated URL', 'anchor', '', observed, 0, url],
    ['native padded rows, ANSI and carriage returns', 'anchor', '', '\x1b[2K' + padded.replace(url, '\x1b[36m' + url + '\x1b[39m').replaceAll('\n', '\r\n'), 0, url],
    ['anchor duplicate across the streams', 'anchor', url, observed, 0, url],
    ['preview padded on stderr', 'sentinel', '', `  Preview         ${url}\n`, 0, url],
    ['preview colon and bare stdout', 'candidate', url, `Preview: ${url}`, 0, url],
    ['a status sentence is not a deployment row', 'candidate', url, 'Preview deployments are protected', 0, url],
    ['stdout labels and triangular gutter', 'anchor', `▲ Production: ${url}\nAliased: ${productionAlias}`, '', 0, url],
    ['conflicting production rows', 'anchor', '', observed.replace(`Production: ${url}`, `Production: ${otherUrl}`), 0, null],
    ['conflicting preview and bare stdout', 'sentinel', otherUrl, `Preview: ${url}`, 0, null],
    ['nonzero exit after reporting a valid URL', 'anchor', url, observed, 1, null],
    ['only alias and dashboard', 'anchor', '', `Inspect: https://vercel.com/team/project/dpl_x\nAliased: ${productionAlias}`, 0, null],
    ['configured alias printed as deployment URL', 'anchor', productionAlias, '', 0, null],
    ['same URL as an alias row', 'anchor', url, `Aliased: ${url}`, 0, null],
    ['dashboard as a production row', 'anchor', '', 'Production: https://vercel.com/team/project/dpl_x', 0, null],
    ['stderr bare URL', 'sentinel', '', url, 0, null],
    ['preview command reported production', 'sentinel', url, `Production: ${url}`, 0, null],
    ['production command reported preview', 'anchor', '', `Preview: ${url}`, 0, null],
    ['preview URL with a path and a valid bare URL', 'sentinel', url, `Preview: ${url}/path`, 0, null],
    ['malformed URL with two candidates in one row', 'anchor', '', `Production: ${url} ${otherUrl}`, 0, null],
    ['invalid origin credentials', 'anchor', '', 'Production: https://me@atlas-anchor-x1.vercel.app', 0, null],
    ['ANSI cannot turn a dashboard hostname into a deployment', 'anchor', '', 'Production: \x1b[36mhttps://vercel.com/team/x\x1b[0m', 0, null],
  ];
  for (const [label, kind, stdout, stderr, status, expected] of cases) {
    const runner = createCli({token: TOKEN, spawn: () => ({status, stdout, stderr})});
    const result = runner.deploy(kind, {...base, productionHostnames: PROD}, repo);
    assert.equal(result.url, expected, label);
    if (expected) assert.equal(result.urls, 1, label + ': repeated output counts as one distinct URL');
  }
  for (const fault of [{signal: 'SIGTERM'}, {error: new Error('buffer exceeded')}]) {
    const runner = createCli({token: TOKEN, spawn: () => ({status: 0, stderr: observed, ...fault})});
    assert.equal(runner.deploy('anchor', base, repo).url, null, 'a signal or spawn error never accepts a URL');
  }
  ok(`CLI: pinned arguments and environment; ${cases.length} production/preview stream fixtures, including BAKA output, aliases, ANSI, conflicts and nonzero exit; signals and spawn errors refuse`);
}

// ---- Mocked Vercel ----------------------------------------------------------------------------------------------
class MockVercel {
  constructor() {
    this.project = goodProject(); this.envs = {envs: [], hiddenProductionEnvCount: 0, pagination: {count: 0, next: null, prev: null}}; this.domains = goodDomains(); this.firewall = goodFirewall();
    this.deployments = new Map(); this.calls = []; this.counter = 0; this.fail = {}; this.onDeploy = null; this.deleteKeepsServing = false; this.deleteKeepsAliases = false;
  }
  production() { return this.project.targets.production ? this.deployments.get(this.project.targets.production.id) : null; }
  create(kind, dir, meta) {
    const n = ++this.counter;
    const id = `dpl_mock${String(n).padStart(4, '0')}`;
    const host = `atlas-m${n}.vercel.app`;
    const files = inventory(join(dir, '.vercel/output/static'));
    const d = {id, url: host, projectId: PROJECT, readyState: 'READY', public: false, prebuilt: true, target: kind === 'anchor' ? 'production' : null, meta: {...meta},
      alias: kind === 'anchor' ? [...PROD] : [], automaticAliases: [], inspectorUrl: `https://vercel.com/o/p/${id}`, name: 'p', createdAt: this.now ? this.now() : Date.now(),
      files, aliasRecords: (kind === 'anchor' ? [...PROD] : [host]).map(alias => ({alias, uid: 'al_' + n, created: '2026-12-15T00:00:00Z'}))};
    this.deployments.set(id, d);
    if (kind === 'anchor') this.project.targets = {production: {id, meta: {...meta}, readyState: 'READY', url: host, createdAt: 1, createdIn: 'x', creator: null, deploymentHostname: host, name: 'p', plan: 'hobby', private: true, type: 'LAMBDAS'}};
    if (this.onDeploy) this.onDeploy(d, this);
    return d;
  }
  view(d) { const {files, aliasRecords, ...rest} = d; return rest; }
  tree(d) {
    const root = [];
    for (const entry of d.files) {
      const parts = entry.path.split('/');
      let level = root;
      for (const part of parts.slice(0, -1)) {
        let dirNode = level.find(node => node.name === part);
        if (!dirNode) { dirNode = {name: part, type: 'directory', mode: 0, children: []}; level.push(dirNode); }
        level = dirNode.children;
      }
      level.push({name: parts.at(-1), type: 'file', mode: 0, uid: entry.sha1});
    }
    return root;
  }
  transport() {
    return async ({method, url, headers}) => {
      const u = new URL(url);
      this.calls.push(method + ' ' + u.pathname);
      if (this.crash) throw new Error('the process was interrupted');
      assert.equal(headers.Authorization, 'Bearer ' + TOKEN);
      // Every request of a team-owned project is scoped to the configured team (target.json teamId).
      assert.equal(u.searchParams.get('teamId'), TEAM, 'every API request carries teamId');
      const json = (status, body) => ({status, headers: {}, body: Buffer.from(JSON.stringify(body))});
      const key = Object.keys(this.fail).find(pattern => (method + ' ' + u.pathname).includes(pattern));
      if (key) return typeof this.fail[key] === 'number' ? json(this.fail[key], {error: {code: 'x'}}) : this.fail[key];
      const path = u.pathname;
      if (path === `/v9/projects/${PROJECT}`) return json(200, this.project);
      if (path === `/v10/projects/${PROJECT}/env`) return json(200, this.envs);
      if (path === `/v9/projects/${PROJECT}/domains`) return json(200, this.domains);
      if (path === '/v1/security/firewall/config') { assert.equal(u.searchParams.get('projectId'), PROJECT); assert.equal(u.searchParams.get('teamId'), TEAM); return json(200, {active: this.firewall, draft: this.firewallDraft ?? null, versions: []}); }
      if (path === '/v7/deployments') {
        const list = [...this.deployments.values()].map(d => ({uid: d.id, url: d.url, projectId: PROJECT, readyState: d.deleted ? 'DELETED' : d.readyState, target: d.target, meta: d.meta,
          createdAt: d.createdAt, created: d.createdAt, name: 'p', type: 'LAMBDAS', creator: {}, team: {id: TEAM}, inspectorUrl: d.inspectorUrl, ownerId: TEAM})).filter(d => d.readyState !== 'DELETED' || this.listDeleted);
        return json(200, {deployments: list, pagination: {count: list.length, next: null, prev: null}});
      }
      let m = path.match(/^\/v13\/deployments\/(.+)$/);
      if (m) {
        const d = [...this.deployments.values()].find(item => item.id === m[1] || item.url === m[1]);
        if (method === 'DELETE') {
          if (!d || d.deleted) return json(404, {});
          d.deleted = !this.deleteKeepsServing;
          if (!this.deleteKeepsAliases) d.aliasRecords = [];
          return json(200, {state: 'DELETED', uid: d.id});
        }
        if (!d || d.deleted) return json(404, {error: {code: 'not_found'}});
        return json(200, this.view(d));
      }
      m = path.match(/^\/v6\/deployments\/(dpl_\w+)\/files$/);
      if (m) return json(200, this.tree(this.deployments.get(m[1])));
      m = path.match(/^\/v2\/deployments\/(dpl_\w+)\/aliases$/);
      if (m) { const d = this.deployments.get(m[1]); return d && (!d.deleted || this.deleteKeepsAliases) ? json(200, {aliases: d.aliasRecords}) : json(404, {}); }
      return json(500, {});
    };
  }
  cli() {
    const calls = this.cliCalls = [];
    return {
      version: () => CLI_VERSION,
      deploy: (kind, options) => {
        const args = deployArgs(kind, options);
        calls.push(args);
        if (this.cliFailure) {
          if (this.cliFailure === 'after-create' || this.cliFailure === 'throw-after-create') this.create(kind, options.dir, options.meta);
          if (this.cliFailure === 'throw-after-create') throw new Error('spawnSync vercel ETIMEDOUT');
          return {status: 1, stdout: '', stderr: 'Error: upload rejected', args, url: null, urls: 0};
        }
        const d = this.create(kind, options.dir, options.meta);
        if (this.cliOutput) return createCli({token: TOKEN, spawn: () => this.cliOutput(d)}).deploy(kind, options, options.dir);
        return {status: 0, stdout: `https://${d.url}\n`, stderr: '', args, url: `https://${d.url}`, urls: 1};
      },
    };
  }
}

// Anonymous HTTP: protected hosts answer 401, deleted ones 404, the API refuses, the dashboard redirects to login.
function anonymous(vercel, overrides = {}) {
  return async ({origin, path, method}) => {
    const url = new URL(origin);
    if (overrides.handler) { const r = overrides.handler({origin, path, method, vercel}); if (r) return r; }
    if (origin === 'https://api.vercel.com') {
      const target = vercel.deployments.get(path.split('/').pop());
      const exposed = target && !target.meta.atlasAnchor && (!overrides.apiKind || target.meta[overrides.apiKind]);
      return {status: exposed ? overrides.apiStatus ?? 403 : 403, headers: {}, body: Buffer.from('{"error":{"code":"forbidden"}}')};
    }
    if (url.host === 'vercel.com') return {status: overrides.inspectorStatus ?? 307, headers: {location: 'https://vercel.com/login?next=%2Fo%2Fp'}, body: Buffer.alloc(0)};
    const deployment = [...vercel.deployments.values()].find(d => d.url === url.host);
    if ((path.startsWith('/_src') || path.startsWith('/_logs')) && !(deployment && deployment.deleted)) return {status: 307, headers: {location: 'https://vercel.com/login?next=%2F_src'}, body: Buffer.alloc(0)};
    if (deployment && deployment.deleted) return {status: 404, headers: {}, body: Buffer.from('The deployment could not be found')};
    if (PROD.includes(url.host)) return {status: 403, headers: {}, body: Buffer.from('Forbidden')};
    return {status: 401, headers: {}, body: Buffer.from('Authentication Required')};
  };
}

// A temporary state directory with a target file, a W2 sentinel shape copy and a W2 package (small files).
function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), 'atlas-w3-'));
  const write = (path, data) => { mkdirSync(dirname(join(root, path)), {recursive: true}); writeFileSync(join(root, path), data); };
  write(TARGET_CONFIG, JSON.stringify({schema: 'atlas-web-candidate-target/1', projectId: PROJECT, teamId: TEAM, productionHostnames: PROD, firewallProjectKey: FIREWALL_KEY}));
  const nonce = sha('sha256', 'nonce-' + root);
  const marker = `atlas-sentinel-${nonce}\n`;
  const paths = ['assets/app-abc12345.js', 'index.html', 'manifest.webmanifest', 'models/atlas.json', 'sw.js'];
  for (const [group, path] of paths.entries())
    write(`${SENTINEL_OUTPUT_DIR}/static/${path}`, sentinelBytes(nonce, 400, group));
  for (const path of ['x.map', 'assets/x.js', 'models/x.bin', 'models/x.bin.gz'])
    write(`${SENTINEL_OUTPUT_DIR}/static/${path}`, sentinelBytes(nonce, marker.length + 64, path));
  write(`${SENTINEL_OUTPUT_DIR}/config.json`, CONFIG_TEXT);
  const sentinelFiles = inventory(join(root, SENTINEL_OUTPUT_DIR, 'static'));
  write(SENTINEL_RECORD, JSON.stringify({schema: 'atlas-web-candidate-sentinel/2', commit: COMMIT, nonce, files: sentinelFiles, shapeAccounting: {apparentBytes: 4000, uniqueBytes: 4000}}));
  for (const [path, text] of [['index.html', '<!doctype html><title>Human Atlas</title>' + 'i'.repeat(400)], ['sw.js', 'self.x=1;' + 's'.repeat(400)], ['manifest.webmanifest', '{"name":"Human Atlas"}'],
    ['assets/app-abc12345.js', 'console.log(1);' + 'a'.repeat(600)], ['models/atlas.json', '{"m":1}' + ' '.repeat(300)]]) write(`${OUTPUT_DIR}/static/${path}`, text);
  write(`${OUTPUT_DIR}/config.json`, CONFIG_TEXT);
  const files = inventory(join(root, OUTPUT_DIR, 'static'));
  const manifest = {schema: 'atlas-web-candidate-manifest/1', commit: COMMIT, outputDir: OUTPUT_DIR, files, shell: ['/'], swRelease: 'r', modelDir: null, config: {}, accounting: {}};
  write(MANIFEST, JSON.stringify(manifest, null, 2));
  const approval = {commit: COMMIT, target: 'web-candidate', approvedBy: 'Atul', approvedOn: '2026-12-18', expiresOn: '2026-12-28', environment: 'preview', scope: 'test'};
  const packaged = {commit: COMMIT, approvalCommit: 'b'.repeat(40), approval, deleteBy: '2026-12-28', output: {manifestSha256: sha('sha256', readFileSync(join(root, MANIFEST)))}};
  return {root, nonce, sentinelFiles, files, manifest, packaged, approval};
}

function harness(over = {}) {
  const fx = fixtureRoot();
  const vercel = new MockVercel();
  let now = Date.parse('2026-12-20T10:00:00Z');
  vercel.now = () => now;
  const answers = [];
  const questions = [];
  const calls = {packageCheck: 0, verify: 0};
  const deps = {
    root: fx.root, env: {VERCEL_TOKEN: TOKEN}, schema: over.schema || PINNED, transport: vercel.transport(), cli: vercel.cli(),
    prompt: async question => { questions.push(question); if (h.onPrompt) h.onPrompt(question, h); if (!answers.length) throw new WebCandidateError('no prompt answer queued'); return answers.shift(); },
    request: anonymous(vercel, over.anonymous || {}), clock: () => now, log: () => {},
    packageCheck: () => { calls.packageCheck++; if (h.packageError) throw new WebCandidateError(h.packageError); return {record: fx.packaged, manifest: fx.manifest}; },
    verifyApproval: () => { calls.verify++; if (h.verifyError) throw new WebCandidateError(h.verifyError); return {head: COMMIT, approvalCommit: h.verifyApprovalCommit || fx.packaged.approvalCommit, approval: fx.approval}; },
  };
  const h = {fx, vercel, deps, answers, questions, calls, advance: ms => { now += ms; }, setNow: t => { now = t; },
    // Answers are queued per run; whatever a refused run did not consume is dropped.
    run: command => runDeployCommand(command, deps).finally(() => { answers.length = 0; }),
    read: path => JSON.parse(readFileSync(join(fx.root, path), 'utf8')),
    exists: path => existsSync(join(fx.root, path)),
    cleanup: () => rmSync(fx.root, {recursive: true, force: true})};
  return h;
}
const anchorAnswer = `anchor ${PROJECT}`;
async function ready(h, {sentinel = true} = {}) {
  h.answers.push(anchorAnswer);
  assert.equal(await h.run('anchor'), true);
  if (!sentinel) return;
  h.answers.push('sentinel');
  assert.equal(await h.run('sentinel'), true);
  h.answers.push(h.fx.nonce.slice(0, 16));
  assert.equal(await h.run('sentinel-confirm'), true);
}
const liveCount = vercel => [...vercel.deployments.values()].filter(d => !d.deleted).length;

// ---- Preflight flows --------------------------------------------------------------------------------------------
{
  const h = harness();
  assert.equal(await h.run('preflight'), true);
  const record = h.read(PREFLIGHT_RECORD);
  assert.equal(record.passed, true); assert.equal(record.ssoProtection, 'all'); assert.deepEqual(record.deniedHosts, PROD);
  assert.ok(!JSON.stringify(record).includes(TOKEN) && !readFileSync(join(h.fx.root, AUDIT_LOG), 'utf8').includes(TOKEN), 'no token in records');
  assert.ok(h.vercel.calls.every(call => call.startsWith('GET ')), 'preflight only reads');
  for (const [endpoint, status] of [['/env', 403], ['/domains', 500], ['firewall', 401], ['/v7/deployments', 404], [`/v9/projects/${PROJECT}`, 429]]) {
    const failing = harness();
    failing.vercel.fail[endpoint] = status;
    await refuses(failing.run('preflight'), new RegExp(`returned ${status}`), 'unreadable ' + endpoint);
    failing.cleanup();
  }
  const noTarget = harness(); rmSync(join(noTarget.fx.root, TARGET_CONFIG));
  await refuses(noTarget.run('preflight'), /target.json/, 'missing target'); noTarget.cleanup();
  const badTarget = harness(); writeFileSync(join(badTarget.fx.root, TARGET_CONFIG), JSON.stringify({schema: 'atlas-web-candidate-target/1', projectId: PROJECT, teamId: null, productionHostnames: [], extra: 1}));
  await refuses(badTarget.run('preflight'), /must have exactly/); badTarget.cleanup();
  const noToken = harness(); noToken.deps.env = {};
  await refuses(noToken.run('preflight'), /set VERCEL_TOKEN/); noToken.cleanup();
  const leaky = harness(); leaky.vercel.fail['/env'] = {status: 500, body: Buffer.from(TOKEN)};
  await assert.rejects(leaky.run('preflight'), error => !error.message.includes(TOKEN)); leaky.cleanup();
  const dashboard = harness({schema: {...PINNED, dashboardConfirmations: ['Shareable Links: none']}});
  dashboard.answers.push('confirmed 2026-12-19');
  await refuses(dashboard.run('preflight'), /was not confirmed/, 'a wrong or stale dashboard confirmation');
  dashboard.answers.push('confirmed 2026-12-20');
  assert.equal(await dashboard.run('preflight'), true);
  assert.deepEqual(dashboard.read(PREFLIGHT_RECORD).dashboardConfirmations, [{setting: 'Shareable Links: none', on: '2026-12-20'}]);
  dashboard.cleanup();
  h.cleanup();
  ok('preflight: reads only, records a token-free snapshot; unreadable endpoints, missing target or token, stale dashboard confirmations stop it');
}

// ---- Anchor ---------------------------------------------------------------------------------------------------------
{
  const h = harness();
  h.answers.push('yes');
  await refuses(h.run('anchor'), /was not confirmed/);
  assert.equal(h.vercel.cliCalls.length, 0, 'no deployment without the typed confirmation');
  h.vercel.cliOutput = d => ({status: 0, stdout: '', stderr: bakaAnchorRows('https://' + d.url)});
  h.answers.push(anchorAnswer);
  assert.equal(await h.run('anchor'), true);
  assert.ok(h.vercel.cliCalls[0].includes('--prod'), 'only the anchor uses --prod');
  const anchor = h.read(ANCHOR_RECORD);
  assert.equal(anchor.status, 'current'); assert.equal(anchor.anchorId, ANCHOR_ID()); assert.equal(anchor.files.compared, true);
  assert.equal(h.vercel.production().meta.atlasAnchor, ANCHOR_ID());
  assert.equal(await h.run('anchor'), true, 'a current anchor is kept');
  assert.equal(h.vercel.cliCalls.length, 1);
  h.cleanup();

  const other = harness();
  other.vercel.create('anchor', other.fx.root + '/.web-candidate/package', {});
  other.answers.push(anchorAnswer);
  await refuses(other.run('anchor'), /production deployment that is not this tool's anchor/);
  assert.equal(other.vercel.cliCalls.length, 0);
  other.cleanup();

  const wrong = harness();
  wrong.vercel.onDeploy = (d, v) => { d.target = null; v.project.targets = {}; };
  wrong.answers.push(anchorAnswer);
  await refuses(wrong.run('anchor'), /target preview, not production[\s\S]*deleted automatically: deployment dpl_mock0001 deleted and verified/);
  assert.equal(liveCount(wrong.vercel), 0);
  wrong.cleanup();

  const leak = harness({anonymous: {handler: ({origin}) => origin.includes(PROD[0]) ? {status: 200, headers: {}, body: Buffer.from('Nothing is published')} : null}});
  leak.answers.push(anchorAnswer);
  await refuses(leak.run('anchor'), /anchor sweep failed/);
  assert.equal(leak.read(ANCHOR_RECORD).status, 'SWEEP FAILED');
  assert.equal(await leak.run('audit'), false, 'audit flags a recorded anchor whose sweep failed');
  assert.equal(liveCount(leak.vercel), 1, 'the anchor itself is never deleted by the tool');
  leak.answers.push('sentinel');
  await refuses(leak.run('sentinel'), /anchor is not verified/);
  leak.cleanup();
  ok('anchor: typed confirmation, placeholder only, production check, refuses a foreign production deployment, wrong target deleted, failed sweep blocks later steps');
}

{
  const h = harness();
  h.vercel.cliOutput = d => ({status: 0, stdout: '', stderr: bakaAnchorRows('https://' + d.url) + '\nProduction: https://wrong-x.vercel.app'});
  h.answers.push(anchorAnswer);
  await refuses(h.run('anchor'), /deployment URLs disagree[\s\S]*refusing to delete a production deployment[\s\S]*INCIDENT/);
  const production = h.vercel.production();
  const incident = deploy.openIncidents({root: h.fx.root})[0];
  assert.equal(incident.deploymentId, production.id, 'audit retains the deployment found through per-run metadata');
  assert.equal(incident.meta.atlasRun, production.meta.atlasRun);
  assert.equal(h.exists(ANCHOR_RECORD), false, 'metadata recovery cannot adopt the anchor');
  const logs = []; h.deps.log = message => logs.push(message);
  assert.equal(await h.run('audit'), false);
  assert.match(logs.join('\n'), /anchor placeholder has no verified local sweep/);
  assert.match(logs.join('\n'), /open incident .*anchor-/);
  await refuses(h.run('anchor'), /open incident/);
  await refuses(h.run('sentinel'), /open incident/);
  assert.equal(await h.run('delete'), false, 'an incident retry cannot automatically remove production');
  assert.ok(!h.vercel.calls.some(call => call.startsWith('DELETE')));
  production.deleted = true; // Inventory is empty, but the project still points at the old target.
  assert.equal(await h.run('delete'), false, 'a stale production target blocks incident closure');
  h.vercel.project.targets = {}; // Simulate completion of the maintainer's dashboard action.
  assert.equal(await h.run('delete'), true);
  assert.deepEqual(deploy.openIncidents({root: h.fx.root}), []);
  h.cleanup();

  const foreign = harness();
  foreign.vercel.cliOutput = d => ({status: 0, stdout: '', stderr: bakaAnchorRows('https://' + d.url)});
  foreign.vercel.onDeploy = (d, v) => {
    const wrongView = {...v.view(d), meta: {...d.meta, atlasRun: '0123456789abcdef'}};
    v.fail['GET /v13/deployments/' + d.url] = {status: 200, body: Buffer.from(JSON.stringify(wrongView))};
  };
  foreign.answers.push(anchorAnswer);
  await refuses(foreign.run('anchor'), /without this run's metadata[\s\S]*INCIDENT/);
  assert.equal(foreign.exists(ANCHOR_RECORD), false, 'a parsed hostname cannot bypass the deployment metadata check');
  assert.ok(!foreign.vercel.calls.some(call => call.startsWith('DELETE')));
  foreign.cleanup();

  const legacy = harness();
  legacy.vercel.create('anchor', legacy.fx.root + '/.web-candidate/package', {atlasAnchor: ANCHOR_ID()});
  const legacyLogs = []; legacy.deps.log = message => legacyLogs.push(message);
  assert.equal(await legacy.run('audit'), false, 'the first BAKA attempt predated per-run incidents');
  assert.match(legacyLogs.join('\n'), /anchor placeholder has no verified local sweep/);
  await refuses(legacy.run('anchor'), /production deployment that is not this tool's anchor/);
  assert.ok(!legacy.vercel.calls.some(call => call.startsWith('DELETE')));
  legacy.cleanup();
  ok('anchor recovery: ambiguous CLI output leaves production untouched and blocks uploads; audit finds failed sweeps and legacy placeholders; incident cleanup verifies both the inventory and production target');
}

{
  const h = harness({schema: SETTINGS_ONLY});
  h.vercel.onDeploy = d => {
    Object.assign(d, {readySubstate: 'PROMOTED', type: 'LAMBDAS', isInstantStatic: true, functions: null, routes: null,
      lambdas: [{id: 'bld_fixture', entrypoint: '.', readyState: 'READY', output: []}],
      env: [...anchorEnvironment.runtime], build: {env: [...anchorEnvironment.build]}});
  };
  h.answers.push(anchorAnswer);
  await refuses(h.run('anchor'), /deployment.env .*nonempty[\s\S]*INCIDENT/, 'the reported BAKA blockers still prevent anchor adoption');
  assert.equal(h.exists(ANCHOR_RECORD), false);
  assert.equal(deploy.openIncidents({root: h.fx.root})[0].deploymentId, h.vercel.production().id);
  assert.ok(!h.vercel.calls.some(call => call.startsWith('DELETE')));
  assert.equal(await h.run('audit'), false);
  h.cleanup();
  ok('BAKA anchor recovery: the observed nonempty runtime environment still blocks verification and leaves production for manual review');
}

// ---- Sentinel -------------------------------------------------------------------------------------------------------
{
  const h = harness();
  h.answers.push('sentinel');
  await refuses(h.run('sentinel'), /anchor record/, 'no sentinel before the anchor');
  await ready(h, {sentinel: false});
  h.answers.push('sentinel');
  assert.equal(await h.run('sentinel'), true);
  const args = h.vercel.cliCalls.at(-1);
  assert.ok(args.includes('preview') && !args.includes('--prod'));
  const record = h.read(SENTINEL_DEPLOYMENT);
  assert.equal(record.passed, true); assert.equal(record.uploadRehearsal.uploaded, true); assert.ok(record.sweep.requests > 50);
  assert.doesNotMatch(JSON.stringify(args), new RegExp(h.fx.nonce), 'the nonce is not in the metadata');
  h.answers.push('0000000000000000');
  await refuses(h.run('sentinel-confirm'), /positive control failed/);
  h.advance(3 * 3600e3);
  h.answers.push(h.fx.nonce.slice(0, 16));
  await refuses(h.run('sentinel-confirm'), /more than two hours old/);
  h.advance(-3 * 3600e3);
  h.answers.push(h.fx.nonce.slice(0, 16));
  assert.equal(await h.run('sentinel-confirm'), true);
  const done = h.read(SENTINEL_DEPLOYMENT);
  assert.ok(done.positiveControl); assert.equal(done.deletion.verified, true); assert.equal(done.deletion.sweep.passed, true);
  assert.equal(liveCount(h.vercel), 1, 'only the anchor remains');
  h.cleanup();

  for (const [label, anonymousOver, pattern] of [
    ['nonce served', {handler: ({origin, path, vercel}) => { const d = [...vercel.deployments.values()].find(x => origin.includes(x.url) && x.meta.atlasSentinel && !x.deleted); return d && path === '/' ? {status: 200, headers: {}, body: Buffer.from('served')} : null; }}, /200 is not a refusal|reachable/],
    ['open OPTIONS', {handler: ({origin, method, vercel}) => [...vercel.deployments.values()].some(x => origin.includes(x.url) && x.meta.atlasSentinel && !x.deleted) && method === 'OPTIONS' ? {status: 204, headers: {}, body: Buffer.alloc(0)} : null}, /204 is not a refusal/],
    ['anonymous API answers', {apiStatus: 200}, /anonymous API request/],
    ['dashboard inspector open', {inspectorStatus: 200}, /dashboard inspector URL/],
  ]) {
    const leak = harness({anonymous: anonymousOver});
    await ready(leak, {sentinel: false});
    leak.answers.push('sentinel');
    await refuses(leak.run('sentinel'), new RegExp(pattern.source + '[\\s\\S]*deleted automatically: deployment dpl_mock0002 deleted and verified'), label);
    assert.equal(liveCount(leak.vercel), 1, label + ': sentinel deleted');
    leak.cleanup();
  }

  const settings = harness();
  await ready(settings, {sentinel: false});
  settings.vercel.onDeploy = (d, v) => { if (d.meta.atlasSentinel) v.project.ssoProtection.deploymentType = 'preview'; };
  settings.answers.push('sentinel');
  await refuses(settings.run('sentinel'), /not "all" deployments[\s\S]*NOT VERIFIED/, 'protection lowered during the upload');
  settings.cleanup();

  const upload = harness();
  await ready(upload, {sentinel: false});
  upload.vercel.cliFailure = 'after-create';
  upload.answers.push('sentinel');
  await refuses(upload.run('sentinel'), /did not report exactly one deployment URL[\s\S]*upload rejected[\s\S]*deleted and verified/);
  const rehearsal = upload.read(SENTINEL_DEPLOYMENT).uploadRehearsal;
  assert.equal(rehearsal.uploaded, false); assert.match(rehearsal.failure, /upload rejected/);
  assert.equal(liveCount(upload.vercel), 1, 'a deployment created by a failed CLI call is found by its metadata and deleted');
  upload.cleanup();

  const changed = harness();
  await ready(changed, {sentinel: false});
  writeFileSync(join(changed.fx.root, SENTINEL_OUTPUT_DIR, 'static/index.html'), 'real content');
  changed.answers.push('sentinel');
  await refuses(changed.run('sentinel'), /differs from the manifest/);
  assert.equal(changed.vercel.cliCalls.length, 1, 'only the anchor was deployed');
  changed.cleanup();
  ok('sentinel: needs the anchor; preview only; upload-size rehearsal recorded (also when rejected); leaks, open OPTIONS, API or dashboard exposure and lowered protection delete it; positive control and verified deletion');
}

// ---- Candidate deploy -------------------------------------------------------------------------------------------
{
  const h = harness();
  await ready(h);
  h.answers.push(COMMIT.slice(0, 12));
  assert.equal(await h.run('deploy'), true);
  assert.equal(h.calls.packageCheck, 1); assert.equal(h.calls.verify, 1);
  const args = h.vercel.cliCalls.at(-1);
  assert.deepEqual(args.slice(2, 5), ['--prebuilt', '--environment', 'preview']);
  assert.ok(args.includes(`atlasCandidate=${COMMIT.slice(0, 12)}`) && args.includes('atlasDeleteBy=2026-12-28'));
  const record = h.read(deploymentRecordPath(COMMIT));
  assert.equal(record.deleteBy, '2026-12-28'); assert.equal(record.postflight.length, 1); assert.equal(record.postflight[0].files.contentCompared, true);
  assert.equal(record.sweeps[0].passed, true); assert.equal(record.deletion, null);
  assert.ok(!readFileSync(join(h.fx.root, deploymentRecordPath(COMMIT)), 'utf8').includes(TOKEN));
  h.answers.push(COMMIT.slice(0, 12));
  await refuses(h.run('deploy'), /already has a live candidate/);
  assert.equal(await h.run('postflight'), true);
  assert.equal(h.read(deploymentRecordPath(COMMIT)).postflight.length, 2);
  assert.equal(await h.run('audit'), true);
  h.setNow(Date.parse('2026-12-28T00:00:00Z'));
  assert.equal(await h.run('audit'), false, 'an overdue candidate is flagged');
  assert.equal(await h.run('delete'), true, 'deletion is allowed after expiry');
  const deleted = h.read(deploymentRecordPath(COMMIT));
  assert.equal(deleted.deletion.verified, true); assert.match(deleted.status, /restorable by the owner for up to 30 days/);
  await refuses(h.run('postflight'), /already deleted/);
  assert.equal(await h.run('audit'), true, 'nothing live but the anchor');
  h.cleanup();
  ok('deploy: fresh check-package, preflight, anchor, sentinel, typed SHA and approval re-check precede a preview upload; postflight and sweep recorded; audit flags expiry; delete verified');
}
{
  const refusals = [
    ['stale or expired approval at check-package', h => { h.packageError = 'the approval for x expired on 2026-12-19'; }, /expired/],
    ['approval expires between check-package and upload', h => { h.verifyError = 'the approval expired'; }, /approval expired/],
    ['approval replaced on main', h => { h.verifyApprovalCommit = 'c'.repeat(40); }, /approval changed after check-package/],
    ['sentinel older than two hours', h => { h.advance(2 * 3600e3 + 1); }, /more than two hours old/],
    ['staged file changed', h => { writeFileSync(join(h.fx.root, OUTPUT_DIR, 'static/index.html'), 'changed'); }, /differs from the manifest/],
    ['manifest changed', h => { writeFileSync(join(h.fx.root, MANIFEST), readFileSync(join(h.fx.root, MANIFEST), 'utf8') + ' '); }, /manifest changed/],
    ['anchor replaced', h => { h.vercel.project.targets.production.id = 'dpl_other0001'; }, /no longer the current production deployment/],
    ['protection lowered', h => { h.vercel.project.ssoProtection.deploymentType = 'prod_deployment_urls_and_all_previews'; }, /not "all"/],
    ['automation bypass created', h => { h.vercel.project.protectionBypass = {BYPASSSECRETVALUE0123456789: {scope: 'automation-bypass', createdAt: 1, createdBy: 'u'}}; }, /automation-bypass/],
    ['Git reconnected', h => { h.vercel.project.link = {type: 'github', deployHooks: []}; }, /Git repository/],
    ['WAF rule disabled', h => { h.vercel.firewall.rules[0].active = false; }, /no active, valid WAF Deny/],
    ['wrong typed SHA', h => { h.wrongSha = true; }, /was not confirmed/],
  ];
  for (const [label, arrange, pattern] of refusals) {
    const h = harness();
    await ready(h);
    arrange(h);
    h.answers.push(h.wrongSha ? COMMIT.slice(0, 11) + 'b' : COMMIT.slice(0, 12));
    await refuses(h.run('deploy'), pattern, label);
    assert.equal(h.vercel.cliCalls.length, 2, label + ': nothing uploaded (only anchor and sentinel)');
    h.cleanup();
  }
  for (const [label, schema, pattern] of [
    ['deployment schema unpinned', SETTINGS_ONLY, /deployment response schema is pinned from the documented API only/],
    ['file uid not a SHA-1', {...PINNED, fileTree: {prefix: '', uidIsSha1: false}}, /file tree shape is not pinned/],
    ['file tree prefix unknown', {...PINNED, fileTree: {prefix: null, uidIsSha1: true}}, /file tree shape is not pinned/],
  ]) {
    const h = harness({schema});
    await ready(h);
    h.answers.push(COMMIT.slice(0, 12));
    await refuses(h.run('deploy'), pattern, label);
    assert.equal(h.calls.packageCheck, 0, label + ': refused before anything else');
    h.cleanup();
  }
  const noSentinel = harness();
  await ready(noSentinel, {sentinel: false});
  noSentinel.answers.push(COMMIT.slice(0, 12));
  await refuses(noSentinel.run('deploy'), /sentinel deployment record/);
  noSentinel.answers.push('sentinel');
  await noSentinel.run('sentinel');
  noSentinel.answers.push(COMMIT.slice(0, 12));
  await refuses(noSentinel.run('deploy'), /sentinel steps are incomplete/, 'no positive control yet');
  noSentinel.cleanup();
  ok(`deploy refusals before any upload: ${refusals.length + 4} cases (stale approval, expiry mid-run, replaced approval, old sentinel, changed bytes, anchor, settings, bypass, Git, WAF, typed SHA, unpinned schema, missing positive control)`);
}
{
  const failures = [
    ['production alias assigned', (d, v) => { d.alias.push(PROD[0]); }, /holds the production hostname/],
    ['promoted to production', (d, v) => { d.target = 'production'; v.project.targets.production.id = d.id; }, /target production/],
    ['Shareable Link on the alias', (d) => { d.aliasRecords[0].protectionBypass = {SHARESECRET0123456789AB: {scope: 'shareable-link', createdAt: 1, createdBy: 'u'}}; }, /shareable-link/],
    ['access grant on the alias', (d) => { d.aliasRecords[0].protectionBypass = {u1: {scope: 'user', access: 'granted', createdAt: 1, lastUpdatedAt: 1, lastUpdatedBy: 'u'}}; }, /scopes: user/],
    ['protection exception on the alias', (d) => { d.aliasRecords[0].protectionBypass = {x: {scope: 'alias-protection-override', createdAt: 1, createdBy: 'u'}}; }, /alias-protection-override/],
    ['unlisted alias', (d) => { d.aliasRecords.push({alias: 'other.vercel.app', uid: 'u'}); }, /alias other.vercel.app that its record does not list/],
    ['extra uploaded file', (d) => { d.files.push({path: 'secret.txt', sha1: 'f'.repeat(40)}); }, /unexpected file secret.txt/],
    ['missing uploaded file', (d) => { d.files = d.files.slice(1); }, /missing file/],
    ['different uploaded content', (d) => { d.files[0] = {...d.files[0], sha1: '0'.repeat(40)}; }, /different content/],
    ['public deployment', (d) => { d.public = true; }, /public/],
    ['environment variables', (d) => { d.env = ['X']; }, /environment/],
    ['function in the deployment', (d) => { d.functions = {x: {}}; }, /functions/],
    ['metadata changed', (d) => { d.meta.extra = '1'; }, /metadata differs/],
    ['protection lowered after upload', (d, v) => { v.project.ssoProtection.deploymentType = 'preview'; }, /not "all"/],
    ['Trusted Sources widened after upload', (d, v) => { v.project.trustedSources.projects = {prj_x: {label: 'x'}}; }, /trusted projects/],
  ];
  for (const [label, mutate, pattern] of failures) {
    const h = harness();
    await ready(h);
    h.vercel.onDeploy = (d, v) => { if (d.meta.atlasCandidate) mutate(d, v); };
    h.answers.push(COMMIT.slice(0, 12));
    await refuses(h.run('deploy'), new RegExp(pattern.source + '[\\s\\S]*deleted automatically'), label);
    const d = [...h.vercel.deployments.values()].find(x => x.meta.atlasCandidate);
    assert.ok(d.deleted, label + ': the candidate was deleted');
    assert.match(readFileSync(join(h.fx.root, AUDIT_LOG), 'utf8'), /"event":"delete"/);
    h.cleanup();
  }
  for (const [label, anonymousOver, pattern] of [
    ['content served anonymously', {handler: ({origin, path, vercel}) => [...vercel.deployments.values()].some(x => origin.includes(x.url) && x.meta.atlasCandidate && !x.deleted) && path === '/index.html' ? {status: 200, headers: {}, body: Buffer.from('<!doctype html>')} : null}, /200 is not a refusal/],
    ['anonymous API exposure', {apiStatus: 200, apiKind: 'atlasCandidate'}, /anonymous API request/],
    ['redirect to a foreign login', {handler: ({origin, vercel}) => [...vercel.deployments.values()].some(x => origin.includes(x.url) && x.meta.atlasCandidate && !x.deleted) ? {status: 302, headers: {location: 'https://evil.example/login'}, body: Buffer.alloc(0)} : null}, /not https:\/\/vercel\.com/],
  ]) {
    const h = harness({anonymous: anonymousOver});
    await ready(h);
    h.answers.push(COMMIT.slice(0, 12));
    await refuses(h.run('deploy'), new RegExp(pattern.source + '[\\s\\S]*deleted automatically'), label);
    assert.ok([...h.vercel.deployments.values()].find(x => x.meta.atlasCandidate).deleted, label);
    h.cleanup();
  }
  ok(`postflight failures delete the candidate automatically: ${failures.length + 3} cases (production alias, promotion, share links, grants, exceptions, unlisted alias, file inventory and content, public, env, functions, metadata, settings, anonymous leaks)`);
}

// ---- Deletion failures ----------------------------------------------------------------------------------------------
{
  const cases2 = [
    ['API refuses the deletion', h => { h.vercel.fail['DELETE /v13/deployments'] = 500; }, /DELETION OF dpl_mock0003 NOT VERIFIED[\s\S]*returned 500/],
    ['API does not confirm', h => { h.vercel.fail['DELETE /v13/deployments'] = {status: 200, body: Buffer.from('{"state":"READY","uid":"dpl_mock0003"}')}; }, /NOT VERIFIED[\s\S]*did not confirm/],
    ['still served after deletion', h => { h.vercel.deleteKeepsServing = true; }, /NOT VERIFIED[\s\S]*still returned by the API/],
    ['aliases kept after deletion', h => { h.vercel.deleteKeepsAliases = true; }, /NOT VERIFIED[\s\S]*still holds aliases/],
  ];
  for (const [label, arrange, pattern] of cases2) {
    const h = harness();
    await ready(h);
    h.answers.push(COMMIT.slice(0, 12));
    await h.run('deploy');
    arrange(h);
    let message = '';
    const passed = await h.run('delete').catch(error => { message = error.message; return 'threw'; });
    const record = h.read(deploymentRecordPath(COMMIT));
    assert.equal(record.deletion.verified, false, label);
    assert.ok(passed === false || passed === 'threw', label + ': reported as failure');
    assert.match(readFileSync(join(h.fx.root, AUDIT_LOG), 'utf8'), /DELETE-NOT-VERIFIED/, label);
    assert.match(record.deletion.problems.join('\n') + message, new RegExp(pattern.source.split('[\\s\\S]*').at(-1)), label);
    assert.ok(record.status.startsWith('deployed'), label + ': not marked deleted');
    h.cleanup();
  }
  const postflightDeleteFails = harness();
  await ready(postflightDeleteFails);
  postflightDeleteFails.vercel.onDeploy = (d, v) => { if (d.meta.atlasCandidate) { d.public = true; v.fail['DELETE /v13/deployments'] = 503; } };
  postflightDeleteFails.answers.push(COMMIT.slice(0, 12));
  await refuses(postflightDeleteFails.run('deploy'), /public[\s\S]*DELETION OF dpl_mock0003 NOT VERIFIED[\s\S]*Delete it in the Vercel dashboard/);
  postflightDeleteFails.cleanup();

  const anchorGuard = harness();
  await ready(anchorGuard, {sentinel: false});
  const ctxAnchor = anchorGuard.read(ANCHOR_RECORD).deploymentId;
  await refuses(deploy.deleteAndVerify({root: anchorGuard.fx.root, schema: PINNED, api: null, clock: Date.now, redact: x => x}, ctxAnchor, {reason: 'test'}), /refusing to delete the production anchor/);
  await refuses(deploy.deleteAndVerify({root: anchorGuard.fx.root, schema: PINNED, api: null, clock: Date.now, redact: x => x}, 'not-an-id', {reason: 'test'}), /malformed/);
  anchorGuard.cleanup();
  ok('deletion: unsuccessful, unconfirmed, still-served or still-aliased deletions are reported and logged as NOT VERIFIED; the anchor and malformed ids are refused');
}

// ---- Cleanup gap, recovery and incidents ----------------------------------------------------------------------------
const incidents = h => existsSync(join(h.fx.root, INCIDENT_DIR)) ? readdirSync(join(h.fx.root, INCIDENT_DIR)).map(name => h.read(`${INCIDENT_DIR}/${name}`)) : [];
const openOnes = h => incidents(h).filter(item => item.status === 'open');
const byMeta = (h, key) => [...h.vercel.deployments.values()].filter(d => d.meta[key]);
const view = (h, d, over = {}) => ({status: 200, body: Buffer.from(JSON.stringify({...h.vercel.view(d), ...over}))});
const CANDIDATE_HOST = 'GET /v13/deployments/atlas-m3.vercel.app';
const SENTINEL_HOST = 'GET /v13/deployments/atlas-m2.vercel.app';
{
  // The CLI reported the upload, but the id lookup by hostname fails, times out or returns something that is not
  // this run's deployment: the deployment is found by hostname, project and run metadata and deleted (verified).
  const lookups = [
    ['lookup fails (500)', () => 500],
    ['lookup times out', () => ({error: 'timeout'})],
    ['lookup returns a malformed id', (h, d) => view(h, d, {id: 'dpl_!!'})],
    ['lookup returns no id', (h, d) => view(h, d, {id: undefined})],
    ['lookup returns a non-JSON body', () => ({status: 200, body: Buffer.from('<html>')})],
    ['lookup returns another project', (h, d) => view(h, d, {projectId: 'prj_other0001'})],
    ['lookup returns another hostname', (h, d) => view(h, d, {url: 'atlas-other.vercel.app'})],
    ["lookup returns a deployment without this run's metadata", (h, d) => view(h, d, {meta: {atlasCandidate: COMMIT.slice(0, 12), atlasDeleteBy: '2026-12-28'}})],
    ['lookup returns the production anchor', h => view(h, h.vercel.production())],
  ];
  for (const [label, response] of lookups) {
    const h = harness();
    await ready(h);
    h.vercel.onDeploy = (d, v) => { if (d.meta.atlasCandidate) v.fail[CANDIDATE_HOST] = response(h, d); };
    h.answers.push(COMMIT.slice(0, 12));
    await refuses(h.run('deploy'), /candidate atlas-m3\.vercel\.app was uploaded but its deployment id could not be resolved[\s\S]*deployment dpl_mock0003 deleted and verified/, label);
    const [candidate] = byMeta(h, 'atlasCandidate');
    assert.ok(candidate.deleted, label + ': the uploaded candidate was found by hostname and run metadata and deleted');
    assert.ok(!h.vercel.production().deleted, label + ': the anchor is never deleted');
    assert.ok(!h.vercel.calls.includes('DELETE /v13/deployments/dpl_mock0001'), label + ': no deletion request for the anchor');
    assert.equal(openOnes(h).length, 0, label + ': incident closed on verified deletion');
    assert.match(incidents(h).find(item => item.kind === 'candidate').closure, /deleted and verified: dpl_mock0003/);
    assert.ok(!h.exists(deploymentRecordPath(COMMIT)), label + ': no live record for a deployment that is gone');
    delete h.vercel.fail[CANDIDATE_HOST];
    h.vercel.onDeploy = null;
    h.answers.push(COMMIT.slice(0, 12));
    assert.equal(await h.run('deploy'), true, label + ': a verified cleanup does not block the next deployment');
    h.cleanup();
  }

  // Recovery never touches other deployments: an earlier candidate of the same commit (other run), an unknown
  // deployment and one that serves the same hostname without this run's metadata stay; the incident stays open.
  const unrelated = harness();
  await ready(unrelated);
  const dir = unrelated.fx.root + '/.web-candidate/package';
  const earlier = unrelated.vercel.create('candidate', dir, {atlasCandidate: COMMIT.slice(0, 12), atlasDeleteBy: '2026-12-28', atlasRun: '0000000000000000'});
  const unknown = unrelated.vercel.create('candidate', dir, {});
  unrelated.vercel.onDeploy = (d, v) => {
    if (!d.meta.atlasRun || d.meta.atlasRun === '0000000000000000' || d.twin) return;
    v.fail[`GET /v13/deployments/${d.url}`] = 500;
    v.onDeploy = null;
    const twin = v.create('candidate', dir, {atlasCandidate: d.meta.atlasCandidate});
    twin.url = d.url; twin.twin = true;
  };
  unrelated.answers.push(COMMIT.slice(0, 12));
  await refuses(unrelated.run('deploy'), /could not be resolved[\s\S]*CLEANUP NOT VERIFIED[\s\S]*without this run's metadata; not touched[\s\S]*INCIDENT/, 'hostname shared with a foreign deployment');
  assert.ok(!earlier.deleted && !unknown.deleted, 'an earlier run and an unknown deployment are never deleted');
  assert.ok(!byMeta(unrelated, 'atlasCandidate').find(d => d.twin).deleted, 'the foreign deployment on the same hostname is never deleted');
  assert.equal(openOnes(unrelated).length, 1);
  unrelated.cleanup();

  // Lookup and deployment list both fail: nothing can be identified, so nothing is deleted; the incident blocks
  // anchor, sentinel and deploy until delete verifies the removal.
  const blind = harness();
  await ready(blind);
  blind.vercel.onDeploy = (d, v) => { if (d.meta.atlasCandidate) { v.fail[CANDIDATE_HOST] = {error: 'timeout'}; v.fail['GET /v7/deployments'] = 503; } };
  blind.answers.push(COMMIT.slice(0, 12));
  await refuses(blind.run('deploy'), /could not be resolved[\s\S]*CLEANUP NOT VERIFIED[\s\S]*returned 503[\s\S]*INCIDENT .*incidents\/candidate-[0-9a-f]{16}\.json stays open/);
  const [live] = byMeta(blind, 'atlasCandidate');
  assert.ok(!live.deleted, 'an unidentified deployment is not deleted blindly');
  const [incident] = openOnes(blind);
  assert.equal(incident.host, 'atlas-m3.vercel.app'); assert.equal(incident.deploymentId, null); assert.equal(incident.stage, 'CLEANUP NOT VERIFIED');
  assert.match(readFileSync(join(blind.fx.root, AUDIT_LOG), 'utf8'), /"event":"INCIDENT"/);
  assert.ok(!JSON.stringify(incident).includes(TOKEN));
  delete blind.vercel.fail['GET /v7/deployments'];
  for (const [command, answer] of [['deploy', COMMIT.slice(0, 12)], ['sentinel', 'sentinel'], ['anchor', anchorAnswer]]) {
    blind.answers.push(answer);
    const before = blind.vercel.cliCalls.length;
    await refuses(blind.run(command), /1 open incident\(s\)[\s\S]*run node scripts\/web-candidate\.mjs delete/, command + ' blocked by the incident');
    assert.equal(blind.vercel.cliCalls.length, before, command + ': nothing uploaded');
  }
  assert.equal(await blind.run('audit'), false, 'audit flags the open incident');
  blind.vercel.fail['DELETE /v13/deployments'] = 500;
  assert.equal(await blind.run('delete'), false, 'an incident stays open while the deletion fails');
  assert.equal(openOnes(blind).length, 1);
  delete blind.vercel.fail['DELETE /v13/deployments'];
  assert.equal(await blind.run('delete'), true, 'delete retries the cleanup and verifies it');
  assert.ok(live.deleted); assert.equal(openOnes(blind).length, 0);
  delete blind.vercel.fail[CANDIDATE_HOST]; blind.vercel.onDeploy = null;
  blind.answers.push(COMMIT.slice(0, 12));
  assert.equal(await blind.run('deploy'), true, 'deployments resume after the verified cleanup');
  blind.cleanup();

  // The run is interrupted after the upload (the process dies during the lookup): the incident written before the
  // upload stays open, and delete later finds the deployment by its run metadata.
  const crash = harness();
  await ready(crash);
  crash.vercel.onDeploy = (d, v) => { if (d.meta.atlasCandidate) v.crash = true; };
  crash.answers.push(COMMIT.slice(0, 12));
  await assert.rejects(crash.run('deploy'), /interrupted/);
  crash.vercel.crash = false;
  assert.equal(openOnes(crash)[0].stage, 'resolving the deployment id', 'the incident written before the upload stays open');
  assert.ok(!byMeta(crash, 'atlasCandidate')[0].deleted);
  crash.answers.push(COMMIT.slice(0, 12));
  await refuses(crash.run('deploy'), /open incident/);
  assert.equal(await crash.run('delete'), true);
  assert.ok(byMeta(crash, 'atlasCandidate')[0].deleted); assert.equal(openOnes(crash).length, 0);
  crash.cleanup();

  // The CLI call itself fails after creating a deployment, or the local record cannot be written.
  const thrown = harness();
  await ready(thrown);
  thrown.vercel.cliFailure = 'throw-after-create';
  thrown.answers.push(COMMIT.slice(0, 12));
  await refuses(thrown.run('deploy'), /CLI call failed: spawnSync vercel ETIMEDOUT[\s\S]*deleted and verified/);
  assert.ok(byMeta(thrown, 'atlasCandidate')[0].deleted); assert.equal(openOnes(thrown).length, 0);
  thrown.cleanup();
  const unwritable = harness();
  await ready(unwritable);
  unwritable.vercel.onDeploy = d => { if (d.meta.atlasCandidate) mkdirSync(join(unwritable.fx.root, deploymentRecordPath(COMMIT)), {recursive: true}); };
  unwritable.answers.push(COMMIT.slice(0, 12));
  await refuses(unwritable.run('deploy'), /local deployment record could not be written[\s\S]*deleted and verified/);
  assert.ok(byMeta(unwritable, 'atlasCandidate')[0].deleted); assert.equal(openOnes(unwritable).length, 0);
  unwritable.cleanup();
  ok(`cleanup gap (candidate): ${lookups.length} failed, timed-out or malformed lookups recovered by hostname, project and run metadata and deleted (verified); foreign, earlier and anchor deployments never deleted; unidentifiable, interrupted or unverified cleanups leave a blocking incident that delete resolves`);
}
{
  // The same gap for the sentinel.
  const h = harness();
  await ready(h, {sentinel: false});
  h.vercel.onDeploy = (d, v) => { if (d.meta.atlasSentinel) v.fail[SENTINEL_HOST] = (view(h, d, {id: 'xyz'})); };
  h.answers.push('sentinel');
  await refuses(h.run('sentinel'), /sentinel atlas-m2\.vercel\.app was uploaded but its deployment id could not be resolved[\s\S]*dpl_mock0002 deleted and verified/);
  let record = h.read(SENTINEL_DEPLOYMENT);
  assert.equal(record.uploadRehearsal.uploaded, true); assert.equal(record.deletion.verified, true); assert.match(record.deletion.closure, /deleted and verified/);
  assert.ok(byMeta(h, 'atlasSentinel')[0].deleted);
  delete h.vercel.fail[SENTINEL_HOST]; h.vercel.onDeploy = null;
  h.answers.push('sentinel');
  assert.equal(await h.run('sentinel'), true, 'a verified cleanup allows the next sentinel');
  h.cleanup();

  const blind = harness();
  await ready(blind, {sentinel: false});
  blind.vercel.onDeploy = (d, v) => { if (d.meta.atlasSentinel) { v.fail[SENTINEL_HOST] = 500; v.fail['GET /v7/deployments'] = 500; } };
  blind.answers.push('sentinel');
  await refuses(blind.run('sentinel'), /could not be resolved[\s\S]*CLEANUP NOT VERIFIED/);
  record = blind.read(SENTINEL_DEPLOYMENT);
  assert.equal(record.deletion.verified, false, 'an unverified cleanup is never recorded as verified');
  assert.match(record.deletion.incident, /incidents\/sentinel-/);
  delete blind.vercel.fail['GET /v7/deployments'];
  blind.answers.push('sentinel');
  await refuses(blind.run('sentinel'), /open incident/);
  assert.equal(await blind.run('delete'), true);
  assert.equal(blind.read(SENTINEL_DEPLOYMENT).deletion.verified, true, 'the record follows the verified removal');
  delete blind.vercel.fail[SENTINEL_HOST]; blind.vercel.onDeploy = null;
  blind.answers.push('sentinel');
  assert.equal(await blind.run('sentinel'), true);
  blind.cleanup();

  // A failed CLI call whose stray cannot be looked up: previously recorded as deleted; now an open incident.
  const noUrl = harness();
  await ready(noUrl, {sentinel: false});
  noUrl.vercel.cliFailure = 'after-create';
  noUrl.vercel.onDeploy = (d, v) => { if (d.meta.atlasSentinel) v.fail['GET /v7/deployments'] = 502; };
  noUrl.answers.push('sentinel');
  await refuses(noUrl.run('sentinel'), /did not report exactly one deployment URL[\s\S]*CLEANUP NOT VERIFIED[\s\S]*returned 502/);
  record = noUrl.read(SENTINEL_DEPLOYMENT);
  assert.equal(record.uploadRehearsal.uploaded, false); assert.equal(record.deletion.verified, false);
  assert.ok(!byMeta(noUrl, 'atlasSentinel')[0].deleted);
  delete noUrl.vercel.fail['GET /v7/deployments'];
  assert.equal(await noUrl.run('delete'), true);
  assert.ok(byMeta(noUrl, 'atlasSentinel')[0].deleted);
  noUrl.cleanup();

  // sentinel-confirm whose deletion is not verified opens an incident.
  const confirmFail = harness();
  await ready(confirmFail, {sentinel: false});
  confirmFail.answers.push('sentinel');
  await confirmFail.run('sentinel');
  confirmFail.vercel.deleteKeepsServing = true;
  confirmFail.answers.push(confirmFail.fx.nonce.slice(0, 16));
  await refuses(confirmFail.run('sentinel-confirm'), /NOT VERIFIED[\s\S]*INCIDENT/);
  assert.equal(openOnes(confirmFail).length, 1);
  confirmFail.answers.push('sentinel');
  await refuses(confirmFail.run('sentinel'), /open incident/);
  confirmFail.cleanup();
  ok('cleanup gap (sentinel): malformed lookups recovered and deleted; unidentifiable strays and unverified sentinel-confirm deletions recorded as NOT verified with a blocking incident; delete resolves it');
}
{
  // Unverified automatic and manual deletions open incidents; a malformed incident record fails closed.
  const h = harness();
  await ready(h);
  h.vercel.onDeploy = (d, v) => { if (d.meta.atlasCandidate) { d.public = true; v.fail['DELETE /v13/deployments'] = 503; } };
  h.answers.push(COMMIT.slice(0, 12));
  await refuses(h.run('deploy'), /public[\s\S]*NOT VERIFIED[\s\S]*INCIDENT .*deletion-dpl_mock0003/);
  assert.equal(h.read(deploymentRecordPath(COMMIT)).deletion.verified, false);
  h.answers.push(COMMIT.slice(0, 12));
  await refuses(h.run('deploy'), /open incident/);
  delete h.vercel.fail['DELETE /v13/deployments'];
  assert.equal(await h.run('delete'), true);
  assert.equal(h.read(deploymentRecordPath(COMMIT)).deletion.verified, true);
  assert.match(h.read(deploymentRecordPath(COMMIT)).status, /^deleted/);
  h.cleanup();

  const manual = harness();
  await ready(manual);
  manual.answers.push(COMMIT.slice(0, 12));
  await manual.run('deploy');
  manual.vercel.deleteKeepsAliases = true;
  assert.equal(await manual.run('delete'), false);
  assert.equal(openOnes(manual).length, 1, 'a failed manual deletion opens an incident');
  manual.vercel.deleteKeepsAliases = false;
  byMeta(manual, 'atlasCandidate')[0].aliasRecords = [];
  assert.equal(await manual.run('delete'), true);
  assert.equal(openOnes(manual).length, 0);
  writeFileSync(join(manual.fx.root, INCIDENT_DIR, 'x.json'), '{"schema":"other"}');
  manual.answers.push(COMMIT.slice(0, 12));
  await refuses(manual.run('deploy'), /incident record .*x\.json is malformed/, 'a malformed incident fails closed');
  manual.cleanup();
  ok('unverified automatic, sentinel and manual deletions open incidents that block deployment until delete verifies them; malformed incident records fail closed');
}
{
  // Item 4: everything that can change while the maintainer reads the confirmation is checked again after it.
  const changes = [
    ['protection lowered', h => { h.vercel.project.ssoProtection.deploymentType = 'preview'; }, /not "all"/],
    ['bypass created', h => { h.vercel.project.protectionBypass = {BYPASSSECRETVALUE0123456789: {scope: 'automation-bypass', createdAt: 1, createdBy: 'u'}}; }, /automation-bypass/],
    ['Trusted Sources widened', h => { h.vercel.project.trustedSources.enableVercelCiSameRepository = true; }, /not explicitly off/],
    ['WAF rule disabled', h => { h.vercel.firewall.rules[0].active = false; }, /no active, valid WAF Deny/],
    ['anchor replaced', h => { h.vercel.project.targets.production.id = 'dpl_other0001'; }, /no longer the current production deployment/],
    ['sentinel goes stale', h => { h.advance(2 * 3600e3 + 1); }, /more than two hours old/],
    ['approval expires', h => { h.verifyError = 'the approval expired on 2026-12-20'; }, /approval expired/],
    ['approval replaced', h => { h.verifyApprovalCommit = 'c'.repeat(40); }, /approval changed/],
    ['staged bytes changed', h => { writeFileSync(join(h.fx.root, OUTPUT_DIR, 'static/sw.js'), 'changed'); }, /differs from the manifest/],
    ['incident opened elsewhere', h => { mkdirSync(join(h.fx.root, INCIDENT_DIR), {recursive: true}); writeFileSync(join(h.fx.root, INCIDENT_DIR, 'other.json'), JSON.stringify({schema: 'atlas-web-candidate-incident/1', id: 'other', status: 'open', kind: 'candidate', problems: ['x']})); }, /open incident/],
  ];
  for (const [label, change, pattern] of changes) {
    const h = harness();
    await ready(h);
    h.onPrompt = (question, self) => { if (/first 12 characters/.test(question)) change(self); };
    h.answers.push(COMMIT.slice(0, 12));
    await refuses(h.run('deploy'), pattern, label);
    assert.equal(h.vercel.cliCalls.length, 2, label + ': nothing uploaded after the confirmation');
    h.cleanup();
  }
  for (const [label, change, pattern] of [
    ['protection lowered', h => { h.vercel.project.ssoProtection.deploymentType = 'preview'; }, /not "all"/],
    ['anchor replaced', h => { h.vercel.project.targets.production.id = 'dpl_other0001'; }, /no longer the current production deployment/],
    ['shape copy changed', h => { writeFileSync(join(h.fx.root, SENTINEL_OUTPUT_DIR, 'static/index.html'), 'real content'); }, /differs from the manifest/],
  ]) {
    const h = harness();
    await ready(h, {sentinel: false});
    h.onPrompt = (question, self) => { if (/Type "sentinel"/.test(question)) change(self); };
    h.answers.push('sentinel');
    await refuses(h.run('sentinel'), pattern, 'sentinel: ' + label);
    assert.equal(h.vercel.cliCalls.length, 1, label + ': no sentinel upload');
    h.cleanup();
  }
  ok(`after the typed confirmation, immediately before upload: ${changes.length} candidate and 3 sentinel changes (protection, bypass, Trusted Sources, WAF, anchor, sentinel age, approval, bytes, incidents) stop the upload`);
}

// ---- Audit and device cleanup -------------------------------------------------------------------------------------
{
  const h = harness();
  await ready(h, {sentinel: false});
  assert.equal(await h.run('audit'), true);
  h.vercel.create('candidate', h.fx.root + '/.web-candidate/package', {});
  assert.equal(await h.run('audit'), false, 'a deployment without candidate metadata is flagged');
  const unknown = [...h.vercel.deployments.values()].at(-1); unknown.deleted = true;
  h.vercel.create('sentinel', h.fx.root + '/.web-candidate/package', {atlasSentinel: 'x'});
  h.advance(3 * 3600e3);
  assert.equal(await h.run('audit'), false, 'a live sentinel older than two hours is flagged');
  [...h.vercel.deployments.values()].at(-1).deleted = true;
  h.vercel.create('candidate', h.fx.root + '/.web-candidate/package', {atlasCandidate: 'x'});
  assert.equal(await h.run('audit'), false, 'a candidate without a delete-by date is flagged');
  [...h.vercel.deployments.values()].at(-1).deleted = true;
  assert.equal(await h.run('audit'), true);
  h.vercel.project.targets.production.id = 'dpl_elsewhere1';
  await refuses(h.run('audit').then(ok2 => { if (!ok2) throw new WebCandidateError('flagged'); }), /flagged/);
  h.cleanup();

  const c = harness();
  await ready(c);
  c.answers.push(COMMIT.slice(0, 12));
  await c.run('deploy');
  await refuses(c.run('device-cleanup'), /delete the candidate/);
  await c.run('delete');
  c.answers.push('iQOO 13; DROP TABLE');
  await refuses(c.run('device-cleanup'), /plain characters/);
  c.answers.push('iQOO 13, Chrome profile Atlas candidate', 'yes', 'no');
  await refuses(c.run('device-cleanup'), /was not confirmed/);
  c.answers.push('iQOO 13, Chrome profile Atlas candidate', 'yes', 'yes', 'yes', 'yes', 'yes');
  assert.equal(await c.run('device-cleanup'), true);
  assert.equal(c.read(deploymentRecordPath(COMMIT)).deviceCleanup.length, 1);
  c.cleanup();
  ok('audit flags unknown, stale sentinel, undated candidate and missing anchor; device cleanup only after verified deletion, every step confirmed');
}

// ---- Observed evidence, 2026-12-16 (maintainer's summary of five read-only responses on BAKA) ---------------------
// Built only from what the summary reported; fields it did not mention are absent, never assumed safe. Identifiers
// are placeholders. These fixtures are regressions for the observed state, not complete recordings.
const observedErrorDeployment = () => ({id: 'dpl_observederr01', url: 'human-atlas-err.vercel.app', projectId: PROJECT, readyState: 'ERROR', public: false, prebuilt: false,
  target: 'production', meta: {}, alias: [], automaticAliases: [], inspectorUrl: null, name: 'p', createdAt: Date.parse('2026-12-01T00:00:00Z'), files: [], aliasRecords: []});
const observedProject = () => ({id: PROJECT, name: 'human-atlas', accountId: TEAM, ssoProtection: {deploymentType: 'all'}, gitForkProtection: true, protectedSourcemaps: true,
  env: [], directoryListing: false, link: {type: 'github', deployHooks: []}, oidcTokenConfig: {enabled: true, issuerMode: 'team'}, hasDeployments: true,
  latestDeployments: [{id: 'dpl_observederr01', readyState: 'ERROR', target: 'production', plan: 'hobby', private: true, aliasAssigned: null}],
  targets: {production: {id: 'dpl_observederr01', url: 'human-atlas-err.vercel.app', readyState: 'ERROR', plan: 'hobby', private: true, aliasAssigned: null}}});
const observedFirewall = () => ({active: null, draft: null, versions: []});
const withObserved = h => {
  h.vercel.project = observedProject(); h.vercel.firewall = null;
  h.vercel.deployments.set('dpl_observederr01', observedErrorDeployment());
};
{
  // Schema level: the observed project fails on Trusted Sources (not stored, documented as on), then on the Git link;
  // with both fixed it passes only with a dashboard confirmation for each protection field it does not report.
  const project = observedProject();
  throwsW(() => checkProject(clone(project), P), /trustedSources \(Trusted Sources\) must be an object/, 'observed: Trusted Sources not reported');
  project.trustedSources = {enableVercelCiSameRepository: false};
  throwsW(() => checkProject(clone(project), P), /connected to a Git repository/, 'observed: GitHub link');
  delete project.link;
  const result = checkProject(project, P);
  assert.deepEqual(result.unreported, Object.values(UNREPORTED_CONFIRMATIONS), 'every omitted protection field needs a dashboard confirmation');
  assert.equal(result.production.readyState, 'ERROR');
  throwsW(() => checkProject(observedProject(), {projectId: PROJECT, teamId: null}), /set teamId in target.json/, 'observed: team account');
  throwsW(() => checkFirewall(observedFirewall(), {projectId: PROJECT, productionHostnames: PROD}), /active is null/, 'observed: empty firewall configuration');
  throwsW(() => checkEnvs({envs: []}), /does not report hiddenProductionEnvCount/, 'observed shape needs the count');
  assert.ok(checkEnvs({envs: [], hiddenProductionEnvCount: 0}));
  const domains = {domains: [{name: PROD[0], apexName: 'vercel.app', projectId: PROJECT, verified: true, redirect: null, redirectStatusCode: null, gitBranch: null, customEnvironmentId: null}], pagination: {count: 1, next: null, prev: null}};
  assert.deepEqual(checkDomains(domains, {projectId: PROJECT, productionHostnames: PROD}), {domains: PROD});
  const list = {deployments: [listItem({uid: 'dpl_observederr01', id: 'dpl_observederr01', ownerId: TEAM, team: {id: TEAM}, target: 'production', readyState: 'ERROR', aliasAssigned: null, isRollbackCandidate: false})],
    pagination: {count: 1, next: null, prev: null}};
  assert.equal(checkDeploymentList(list, P)[0].target, 'production');
  // Sanitizer: the zero check is visible, the value is not.
  assert.equal(sanitize({hiddenProductionEnvCount: 0}).hiddenProductionEnvCount, 0);
  assert.equal(sanitize({hiddenProductionEnvCount: 3}).hiddenProductionEnvCount, '<nonzero number>');
  assert.equal(sanitize({count: 0}).count, '<number>');
  ok('observed 2026-12-16 (schema): Trusted Sources unreported and Git link fail; omitted protection fields need confirmation; team id required; empty firewall fails; count must be 0; domain and ERROR list item reconciled; sanitizer shows only zero or nonzero');
}
{
  // Preflight against the observed project stops; after the W4 dashboard steps (Git disconnected, Trusted Sources
  // stored off, WAF rule published) it asks for the fixed and the per-field dashboard confirmations.
  const h = harness();
  withObserved(h);
  await refuses(h.run('preflight'), /Trusted Sources/, 'observed project');
  h.vercel.project.trustedSources = {enableVercelCiSameRepository: false};
  await refuses(h.run('preflight'), /connected to a Git repository/, 'observed Git link');
  delete h.vercel.project.link;
  await refuses(h.run('preflight'), /no published firewall configuration/, 'observed empty firewall');
  h.vercel.firewall = goodFirewall(); h.vercel.firewallDraft = goodFirewall();
  await refuses(h.run('preflight'), /unpublished changes/, 'firewall draft pending');
  h.vercel.firewallDraft = null;
  h.vercel.envs = {envs: []};
  await refuses(h.run('preflight'), /hiddenProductionEnvCount/, 'count not reported');
  h.vercel.envs = {envs: [], hiddenProductionEnvCount: 1};
  await refuses(h.run('preflight'), /hidden production/, 'hidden production variable');
  h.vercel.envs = {envs: [], hiddenProductionEnvCount: 0};
  const settings = Object.values(UNREPORTED_CONFIRMATIONS);
  await refuses(h.run('preflight'), /no prompt answer queued/, 'confirmations are required');
  assert.ok(h.questions[0].includes(settings[0]), 'the first omitted field is asked, and nothing passes without an answer');
  h.questions.length = 0;
  h.answers.push(...settings.map(() => 'confirmed 2026-12-20'));
  assert.equal(await h.run('preflight'), true);
  assert.deepEqual(h.questions.map(q => settings.find(setting => q.includes(setting))), settings, 'one typed confirmation per omitted protection field');
  const record = h.read(PREFLIGHT_RECORD);
  assert.equal(record.productionState, 'ERROR'); assert.equal(record.protectionBypass, 'not reported (dashboard confirmation)');
  assert.equal(record.dashboardConfirmations.length, settings.length);
  h.cleanup();
  // The fixed confirmations of the real EVIDENCE (Shareable Links, Deployment Protection Exceptions) are asked too.
  const fixed = harness({schema: {...PINNED, dashboardConfirmations: EVIDENCE.dashboardConfirmations}});
  assert.equal(EVIDENCE.dashboardConfirmations.length, 2);
  fixed.answers.push('confirmed 2026-12-20', 'confirmed 2026-12-20');
  assert.equal(await fixed.run('preflight'), true);
  assert.ok(/Shareable Links/.test(fixed.questions[0]) && /Deployment Protection Exceptions/.test(fixed.questions[1]));
  fixed.cleanup();
  ok('observed 2026-12-16 (preflight): Trusted Sources, Git link, empty firewall, pending draft and env count stop it; afterwards each omitted protection field and each fixed setting needs a typed dashboard confirmation');
}
{
  // The failed production deployment is never adopted, never deleted by the tool, and blocks the anchor until the
  // maintainer has deleted it and the project lists no live deployment.
  const h = harness();
  h.vercel.deployments.set('dpl_observederr01', observedErrorDeployment());
  h.vercel.project.targets = {production: {id: 'dpl_observederr01', url: 'human-atlas-err.vercel.app', readyState: 'ERROR', meta: {}}};
  h.answers.push(anchorAnswer);
  await refuses(h.run('anchor'), /production target is a ERROR deployment that this tool did not create; it is never used as the anchor/, 'ERROR production target');
  assert.ok(!h.vercel.calls.some(call => call.startsWith('DELETE')), 'the tool never deletes it');
  assert.equal(h.vercel.cliCalls.length, 0, 'nothing uploaded');
  // Even if it carried the anchor metadata and a matching local record, a non-READY production is not the anchor.
  h.vercel.project.targets.production.meta = {atlasAnchor: ANCHOR_ID()};
  mkdirSync(dirname(join(h.fx.root, ANCHOR_RECORD)), {recursive: true});
  writeFileSync(join(h.fx.root, ANCHOR_RECORD), JSON.stringify({projectId: PROJECT, anchorId: ANCHOR_ID(), deploymentId: 'dpl_observederr01', status: 'current'}));
  await refuses(h.run('anchor'), /never used as the anchor/, 'ERROR production with anchor metadata');
  rmSync(join(h.fx.root, ANCHOR_RECORD));
  // Maintainer deleted the target in the dashboard but the list still shows the deployment as live.
  h.vercel.project.targets = {};
  h.answers.push(anchorAnswer);
  await refuses(h.run('anchor'), /still lists 1 live deployment \(production ERROR\)/, 'leftover live deployment');
  h.vercel.deployments.get('dpl_observederr01').deleted = true;
  h.answers.push(anchorAnswer);
  assert.equal(await h.run('anchor'), true, 'a clean project gets the anchor');
  assert.equal(h.read(ANCHOR_RECORD).status, 'current');
  h.cleanup();
  ok('observed 2026-12-16 (failed production deployment): never adopted as the anchor (even with anchor metadata), never deleted or uploaded over by the tool; the anchor waits for an empty project');
}
{
  // Audit reports the failed production target.
  const h = harness();
  await ready(h, {sentinel: false});
  h.vercel.project.targets.production.readyState = 'ERROR';
  const logs = []; h.deps.log = text => logs.push(text);
  assert.equal(await h.run('audit'), false, 'audit exits with flags');
  assert.ok(logs.join('\n').includes('the production target is a ERROR deployment'), 'audit flags it');
  h.cleanup();
  ok('audit flags a production target that is not READY');
}

// ---- W4 configured state, 2026-12-16 (maintainer's summary after the dashboard configuration) ---------------------
// Built from the summary of five read-only responses (BAKA, CLI 69.2.0): only the reported fields, identifiers are
// placeholders. The complete sanitized output was not committed with this change, so these are regressions for the
// reported state, not recordings, and `settings` stays documented (docs/release/vercel-evidence/README.md).
const configuredProject = () => ({id: PROJECT, name: 'human-atlas', accountId: TEAM, ssoProtection: {deploymentType: 'all'}, gitForkProtection: true, protectedSourcemaps: true,
  env: [], directoryListing: false, oidcTokenConfig: {enabled: true, issuerMode: 'team'}, trustedSources: {enableVercelCiSameRepository: false},
  hasDeployments: false, latestDeployments: [], targets: {}});
const publishedRule = () => ({id: 'rule_deny_prod', name: 'Deny production hostname', active: true, valid: true, validationErrors: null,
  action: {mitigate: {action: 'deny', actionDuration: null, rateLimit: null, redirect: null}}, conditionGroup: [{conditions: [{type: 'host', op: 'eq', value: PROD[0]}]}]});
const publishedActive = () => ({changes: [], firewallEnabled: true, id: 'waf_cfg', ips: [], ownerId: TEAM, projectKey: FIREWALL_KEY, updatedAt: '2026-12-16T09:00:00.000Z', version: 1, rules: [publishedRule()]});
const publishedFirewall = () => ({active: publishedActive(), draft: null, versions: []});
const configuredEnvs = () => ({envs: [], hiddenProductionEnvCount: 0});
const configuredDomains = () => ({domains: [{name: PROD[0], apexName: 'vercel.app', projectId: PROJECT, verified: true, redirect: null, redirectStatusCode: null, gitBranch: null, customEnvironmentId: null}],
  pagination: {count: 1, next: null, prev: null}});
const emptyList = () => ({deployments: [], pagination: {count: 0, next: null, prev: null}});
const F = {projectId: PROJECT, firewallProjectKey: FIREWALL_KEY, productionHostnames: PROD, teamId: TEAM};
{
  const project = checkProject(configuredProject(), P);
  assert.equal(project.production, null, 'targets {}: no production target');
  assert.deepEqual(project.unreported, Object.values(UNREPORTED_CONFIRMATIONS), 'fields the summary did not report stay typed dashboard confirmations');
  assert.deepEqual(checkEnvs(configuredEnvs()), {envs: 0, hiddenProductionEnvCount: 0});
  assert.deepEqual(checkDomains(configuredDomains(), {projectId: PROJECT, productionHostnames: PROD}), {domains: PROD});
  assert.deepEqual(checkFirewall(publishedFirewall(), F), {firewall: 'enabled', deniedHosts: PROD});
  assert.deepEqual(checkDeploymentList(emptyList(), P), []);
  // The "<key 1>" project field: an unknown field name stays an error; a documented one is accepted.
  throwsW(() => checkProject({...configuredProject(), '<key 1>': true}, P), /undocumented fields \(<key 1>\)/, 'a redacted field name is never accepted');
  assert.ok(checkProject({...configuredProject(), appliedCve55182Migration: true, gitLFS: false}, P), 'documented digit or capital names pass');
  // Exact project and team ownership.
  const identity = [
    ['another project id', () => checkProject(configuredProject(), {projectId: 'prj_testproject0002', teamId: TEAM}), /another project/],
    ['project id differing only in case', () => checkProject({...configuredProject(), id: PROJECT.toUpperCase()}, P), /another project/],
    ['project in another team', () => checkProject({...configuredProject(), accountId: 'team_otheraccount1'}, P), /another account/],
    ['team project, no teamId configured', () => checkProject(configuredProject(), {projectId: PROJECT, teamId: null}), /set teamId/],
    ['firewall owned by another team', () => checkFirewall({...publishedFirewall(), active: {...publishedActive(), ownerId: 'team_otheraccount1'}}, F), /another account than the configured teamId/],
    ['firewall of another project', () => checkFirewall({...publishedFirewall(), active: {...publishedActive(), projectKey: 'prj_testproject0002#TestKy'}}, F), /another project than the configured projectId/],
    ['firewall projectKey differing only in case', () => checkFirewall({...publishedFirewall(), active: {...publishedActive(), projectKey: FIREWALL_KEY.toUpperCase()}}, F), /another project than the configured projectId/],
    ['firewall projectKey missing', () => { const active = publishedActive(); delete active.projectKey; return checkFirewall({...publishedFirewall(), active}, F); }, /missing projectKey/],
    ['firewall projectKey null', () => checkFirewall({...publishedFirewall(), active: {...publishedActive(), projectKey: null}}, F), /projectKey must be non-empty text/],
    ['firewall projectKey empty', () => checkFirewall({...publishedFirewall(), active: {...publishedActive(), projectKey: ''}}, F), /projectKey must be non-empty text/],
    ['firewall projectKey a number', () => checkFirewall({...publishedFirewall(), active: {...publishedActive(), projectKey: 1}}, F), /projectKey must be non-empty text/],
    ['firewall check without a configured projectId', () => checkFirewall(publishedFirewall(), {firewallProjectKey: FIREWALL_KEY, productionHostnames: PROD, teamId: TEAM}), /configured projectId is required/],
    ['firewall team-owned, no teamId configured', () => checkFirewall(publishedFirewall(), {projectId: PROJECT, firewallProjectKey: FIREWALL_KEY, productionHostnames: PROD, teamId: null}), /set teamId/],
    ['domain of another project', () => checkDomains({...configuredDomains(), domains: [{...configuredDomains().domains[0], projectId: 'prj_other'}]}, {projectId: PROJECT, productionHostnames: PROD}), /another project/],
    ['list item of another team', () => checkDeploymentList({deployments: [listItem({ownerId: 'team_otheraccount1'})], pagination: {count: 1, next: null, prev: null}}, P), /another account/],
  ];
  for (const [label, fn, pattern] of identity) throwsW(fn, pattern, label);
  // Exact production hostname matching: domains and the firewall condition compare exact lower-case DNS names.
  const host = value => () => checkFirewall({...publishedFirewall(), active: {...publishedActive(), rules: [{...publishedRule(), conditionGroup: [{conditions: [{type: 'host', op: 'eq', value}]}]}]}}, F);
  const domain = name => () => checkDomains({...configuredDomains(), domains: [{...configuredDomains().domains[0], name}]}, {projectId: PROJECT, productionHostnames: PROD});
  const hosts = [
    ['firewall host in another case', host(PROD[0].toUpperCase()), /no active, valid WAF Deny rule/],
    ['firewall host with a trailing dot', host(PROD[0] + '.'), /no active, valid WAF Deny rule/],
    ['firewall host of a sibling project', host('human-atlas-other.vercel.app'), /no active, valid WAF Deny rule/],
    ['firewall host as a suffix', host('vercel.app'), /no active, valid WAF Deny rule/],
    ['firewall host with a wildcard', host('*.vercel.app'), /no active, valid WAF Deny rule/],
    ['domain in another case', domain(PROD[0].toUpperCase()), /not a host name/],
    ['domain with a trailing dot', domain(PROD[0] + '.'), /not a host name/],
    ['another domain', domain('human-atlas-other.vercel.app'), /differ from the configured production hostnames/],
    ['an extra domain', () => checkDomains({...configuredDomains(), domains: [...configuredDomains().domains, {...configuredDomains().domains[0], name: 'extra.example.com'}]}, {projectId: PROJECT, productionHostnames: PROD}), /differ/],
    ['no domain', () => checkDomains({domains: [], pagination: {count: 0, next: null, prev: null}}, {projectId: PROJECT, productionHostnames: PROD}), /differ/],
  ];
  for (const [label, fn, pattern] of hosts) throwsW(fn, pattern, label);
  // Published firewall shape (as reported) and every weaker variant.
  const fw = mutate => () => { const body = publishedFirewall(); mutate(body.active, body.active.rules[0]); return checkFirewall(body, F); };
  const firewall = [
    ['updatedAt a number', fw(a => { a.updatedAt = 1765875600000; }), /updatedAt must be non-empty text/],
    ['updatedAt missing', fw(a => { delete a.updatedAt; }), /missing updatedAt/],
    ['version as text', fw(a => { a.version = '1'; }), /version must be a whole number/],
    ['changes not a list', fw(a => { a.changes = {}; }), /changes must be a list/],
    ['top-level conditions', fw(a => { a.conditions = [{id: 'c', name: 'c', active: true, conditionGroup: []}]; }), /conditions \(undocumented meaning\)/],
    ['time-limited deny', fw((a, r) => { r.action.mitigate.actionDuration = '1h'; }), /no active, valid WAF Deny rule/],
    ['rate-limited deny', fw((a, r) => { r.action.mitigate.rateLimit = {algo: 'fixed_window', keys: ['ip'], limit: 1, window: 60}; }), /no active, valid WAF Deny rule/],
    ['deny with a redirect', fw((a, r) => { r.action.mitigate.redirect = {location: 'https://example.com', permanent: false}; }), /no active, valid WAF Deny rule/],
    ['deny skipping system mitigations', fw((a, r) => { r.action.mitigate.bypassSystem = true; }), /bypassSystem/],
    ['undocumented mitigate field', fw((a, r) => { r.action.mitigate.allowList = []; }), /undocumented fields \(allowList\)/],
    ['valid rule with validation errors', fw((a, r) => { r.validationErrors = ['x']; }), /valid but reports validation errors/],
    ['active flag as text', fw((a, r) => { r.active = 'true'; }), /active must be true or false/],
    ['undocumented condition field', fw((a, r) => { r.conditionGroup[0].conditions[0].caseInsensitive = true; }), /undocumented fields \(caseInsensitive\)/],
    ['undocumented condition group field', fw((a, r) => { r.conditionGroup[0].any = true; }), /undocumented fields \(any\)/],
    ['condition with a header key', fw((a, r) => { r.conditionGroup[0].conditions[0].key = 'x-forwarded-host'; }), /no active, valid WAF Deny rule/],
    ['rule without condition groups', fw((a, r) => { r.conditionGroup = []; }), /no active, valid WAF Deny rule/],
    ['active allow rule before the deny', fw(a => { a.rules.unshift({...publishedRule(), id: 'r0', name: 'allow', action: {mitigate: {action: 'allow'}}}); }), /allows requests/],
    ['active bypass in managed rules', fw(a => { a.managedRules = {owasp: {active: true, action: 'bypass'}}; }), /active bypass entry/],
    ['active allow in a ruleset', fw(a => { a.rulesets = {x: {active: true, action: {mitigate: {action: 'allow'}}}}; }), /active allow entry/],
    ['IP entry with an undocumented field', fw(a => { a.ips = [{action: 'deny', hostname: PROD[0], id: 'i', ip: '192.0.2.1', bypass: true}]; }), /undocumented fields \(bypass\)/],
    ['IP bypass', fw(a => { a.ips = [{action: 'bypass', hostname: PROD[0], id: 'i', ip: '192.0.2.1'}]; }), /not deny/],
  ];
  for (const [label, fn, pattern] of firewall) throwsW(fn, pattern, label);
  assert.ok(checkFirewall({...publishedFirewall(), active: {...publishedActive(), managedRules: {owasp: {active: false, action: 'bypass'}, bot_protection: {active: true, action: 'deny'}}}}, F),
    'inactive or blocking managed rules are fine');
  // Domain and deployment list pagination as reported.
  const pages = [
    ['domain list with a next page', () => checkDomains({...configuredDomains(), pagination: {count: 1, next: 5, prev: null}}, {projectId: PROJECT, productionHostnames: PROD}), /more pages/],
    ['undocumented domain pagination field', () => checkDomains({...configuredDomains(), pagination: {count: 1, next: null, prev: null, cursor: 'x'}}, {projectId: PROJECT, productionHostnames: PROD}), /undocumented fields \(cursor\)/],
    ['deployment list prev as text', () => checkDeploymentList({deployments: [], pagination: {count: 0, next: null, prev: 'x'}}, P), /prev must be a number or null/],
    ['undocumented deployment pagination field', () => checkDeploymentList({deployments: [], pagination: {count: 0, next: null, prev: null, total: 0}}, P), /undocumented fields \(total\)/],
  ];
  for (const [label, fn, pattern] of pages) throwsW(fn, pattern, label);
  ok(`W4 configured state 2026-12-16 (schema): configured project, published firewall, env, domain and empty list pass; ${identity.length} project/team ownership, ${hosts.length} hostname, ${firewall.length} firewall and ${pages.length} pagination deviations fail; a redacted field name is never accepted`);
}
{
  // Sanitizer: documented names that the word-key rule would hide are kept; every other non-word key and every map
  // key stays redacted.
  const nonWord = schemaModule.PROJECT_KEYS.filter(key => !wordKey(key));
  assert.deepEqual(nonWord.sort(), ['appliedCve55182Migration', 'gitLFS'], 'the only documented project keys the rule redacts');
  for (const key of nonWord) assert.ok(DOCUMENTED_KEYS.has(key));
  for (const key of [...schemaModule.DEPLOYMENT_KEYS, ...schemaModule.LIST_KEYS]) assert.ok(wordKey(key) || DOCUMENTED_KEYS.has(key), key);
  const shape = sanitize({appliedCve55182Migration: true, gitLFS: false, ssoProtection: {deploymentType: 'all', cve55182MigrationAppliedFrom: 'all', april2026SecurityIncidentMigrationAppliedFrom: null},
    Zq8bypassSecretValue1234567890ab: 1, ABC123456: true, protectionBypass: {gitLFS: {scope: 'automation-bypass'}}});
  assert.equal(shape.appliedCve55182Migration, true); assert.equal(shape.gitLFS, false);
  assert.deepEqual(shape.ssoProtection, {deploymentType: 'all', cve55182MigrationAppliedFrom: 'all', april2026SecurityIncidentMigrationAppliedFrom: null});
  assert.ok(!JSON.stringify(shape).includes('Zq8bypass') && !JSON.stringify(shape).includes('ABC123456'), 'other non-word keys stay redacted');
  assert.deepEqual(Object.keys(shape).filter(key => key.startsWith('<key')), ['<key 1>', '<key 2>']);
  assert.deepEqual(Object.keys(shape.protectionBypass), ['<key 1>'], 'map keys are replaced even when they equal a documented name');
  ok('evidence sanitizer: the documented names behind the redacted "<key 1>" (appliedCve55182Migration or gitLFS) are kept; any other non-word key and every secret map key stays redacted');
}
{
  // Local match check: exact project, team and hostname comparison on BAKA, printed as booleans only.
  const expect = {projectId: PROJECT, teamId: TEAM, hosts: PROD, firewallProjectKey: FIREWALL_KEY};
  assert.deepEqual(matches('project', configuredProject(), expect), {projectId: true, teamId: true});
  assert.deepEqual(matches('domains', configuredDomains(), expect), {projectId: true, hosts: true});
  assert.deepEqual(matches('firewall', publishedFirewall(), expect), {projectId: true, firewallProjectKey: true, teamId: true, hosts: true});
  assert.deepEqual(matches('deployments', emptyList(), expect), {projectId: true, teamId: true});
  const mismatches = [
    ['project', {...configuredProject(), id: 'prj_testproject0002'}, 'projectId'],
    ['project', {...configuredProject(), accountId: 'team_otheraccount1'}, 'teamId'],
    ['domains', {...configuredDomains(), domains: [{...configuredDomains().domains[0], name: PROD[0].toUpperCase()}]}, 'hosts'],
    ['domains', {...configuredDomains(), domains: [{...configuredDomains().domains[0], name: PROD[0] + '.'}]}, 'hosts'],
    ['domains', {...configuredDomains(), domains: [...configuredDomains().domains, {...configuredDomains().domains[0], name: 'extra.vercel.app'}]}, 'hosts'],
    ['domains', {domains: []}, 'projectId'],
    ['firewall', {...publishedFirewall(), active: {...publishedActive(), ownerId: 'team_otheraccount1'}}, 'teamId'],
    ['firewall', {...publishedFirewall(), active: {...publishedActive(), rules: [{...publishedRule(), conditionGroup: [{conditions: [{type: 'host', op: 'eq', value: 'human-atlas-other.vercel.app'}]}]}]}}, 'hosts'],
    ['firewall', {...publishedFirewall(), active: {...publishedActive(), rules: [{...publishedRule(), active: false}]}}, 'hosts'],
    ['firewall', {active: null, draft: null, versions: []}, 'teamId'],
    ['firewall', {active: null, draft: null, versions: []}, 'projectId'],
    ['firewall', {...publishedFirewall(), active: {...publishedActive(), projectKey: 'prj_testproject0002'}}, 'projectId'],
    ['firewall', {...publishedFirewall(), active: (({projectKey, ...rest}) => rest)(publishedActive())}, 'projectId'],
    ['deployments', {deployments: [listItem({ownerId: 'team_otheraccount1'})], pagination: {}}, 'teamId'],
    ['deployments', {deployments: [listItem({projectId: 'prj_other'})], pagination: {}}, 'projectId'],
  ];
  for (const [label, body, key] of mismatches) assert.equal(matches(label, body, expect)[key], false, `${label} ${key} mismatch`);
  assert.equal(parseExpect('project', []), null);
  assert.deepEqual(parseExpect('domains', ['--expect', `projectId=${PROJECT}`, '--expect', `host=${PROD[0]}`]), {projectId: PROJECT, teamId: null, hosts: PROD, firewallProjectKey: null});
  for (const args of [['--expect', 'projectId=x'], ['--expect', `projectId=${PROJECT}`], ['--expect', `host=${PROD[0].toUpperCase()}`, '--expect', `projectId=${PROJECT}`, '--expect', `teamId=${TEAM}`], ['--x', 'y']])
    assert.throws(() => parseExpect('project', args), Error, JSON.stringify(args));
  assert.throws(() => parseExpect('env', ['--expect', `projectId=${PROJECT}`]), /not used for env/);
  assert.throws(() => parseExpect('firewall', ['--expect', `teamId=${TEAM}`, '--expect', `host=${PROD[0]}`]), /firewall needs --expect projectId/);
  const run = spawnSync(process.execPath, ['scripts/web-candidate-evidence.mjs', 'firewall', '--expect', `projectId=${PROJECT}`, '--expect', `teamId=${TEAM}`, '--expect', `host=${PROD[0]}`, '--expect', `firewallProjectKey=${FIREWALL_KEY}`], {cwd: repo, input: JSON.stringify(publishedFirewall()), encoding: 'utf8'});
  assert.equal(run.status, 0, run.stderr);
  const printed = JSON.parse(run.stdout);
  assert.deepEqual(printed.matches, {projectId: true, firewallProjectKey: true, teamId: true, hosts: true});
  assert.equal(printed.shape.active.projectKey, '<prj_ id>#<6 letters>', 'the composite format is shown, its id and suffix are not');
  for (const value of [PROJECT, TEAM, PROD[0], 'human-atlas-test', 'TestKy']) assert.ok(!run.stdout.includes(value), 'the expected values are never printed');
  const bad = spawnSync(process.execPath, ['scripts/web-candidate-evidence.mjs', 'project', '--expect', 'projectId=prj_bad value'], {cwd: repo, input: '{}', encoding: 'utf8'});
  assert.equal(bad.status, 2); assert.ok(!bad.stderr.includes('bad value'), 'an invalid expectation is not echoed');
  ok(`evidence match check: exact project, team and hostname comparison as booleans only; ${mismatches.length} mismatches (case, trailing dot, extra host, other team, inactive rule) are false; values never printed`);
}
{
  // Bootstrap with `settings` observed and `deployment` and the file tree not: preflight, anchor, sentinel and
  // sentinel-confirm run (their own responses are what pins `deployment`), the dashboard confirmations typed before an
  // upload are reused after it, and the content deploy and postflight refuse before anything is read or uploaded.
  const h = harness({schema: EVIDENCE});
  h.vercel.project = configuredProject(); h.vercel.envs = configuredEnvs(); h.vercel.domains = configuredDomains(); h.vercel.firewall = publishedActive();
  h.vercel.project.security = {firewallEnabled: true}; // The live envelope omits firewallBypassIps.
  const asks = EVIDENCE.dashboardConfirmations.length + Object.keys(UNREPORTED_CONFIRMATIONS).length;
  const confirmAll = () => h.answers.push(...Array.from({length: asks}, () => 'confirmed 2026-12-20'));
  confirmAll();
  assert.equal(await h.run('preflight'), true);
  assert.equal(h.questions.length, asks, 'two fixed and six per-field dashboard confirmations');
  h.questions.length = 0;
  confirmAll(); h.answers.push(anchorAnswer);
  assert.equal(await h.run('anchor'), true, 'anchor with settings observed only');
  assert.equal(h.questions.length, asks + 1, 'confirmations asked once, before the upload, then the typed anchor confirmation');
  assert.equal(h.read(ANCHOR_RECORD).deploymentEvidence, 'documented', 'the anchor records that its deployment shape is documented only');
  assert.deepEqual(h.read(ANCHOR_RECORD).files, {compared: false, reason: 'file tree shape not pinned yet'});
  h.questions.length = 0;
  confirmAll(); h.answers.push('sentinel');
  assert.equal(await h.run('sentinel'), true, 'sentinel with settings observed only');
  assert.equal(h.questions.length, asks + 1, 'sentinel: confirmations reused before and after the upload');
  h.answers.push(h.fx.nonce.slice(0, 16));
  assert.equal(await h.run('sentinel-confirm'), true);
  assert.equal(h.read(SENTINEL_DEPLOYMENT).deletion.verified, true);
  const uploads = h.vercel.cliCalls.length;
  assert.equal(uploads, 2, 'only the anchor and sentinel uploaded');
  const staged = join(h.fx.root, SENTINEL_OUTPUT_DIR, 'static');
  writeFileSync(join(staged, 'index.html'), 'unexpected payload');
  const shape = h.read(SENTINEL_RECORD);
  writeFileSync(join(h.fx.root, SENTINEL_RECORD), JSON.stringify({...shape, files: inventory(staged)}));
  await refuses(h.run('sentinel'), /outside the generated rehearsal/, 'changed sentinel bytes with matching manifest');
  confirmAll(); h.answers.push(COMMIT.slice(0, 12));
  await refuses(h.run('deploy'), /deployment response schema is pinned from the documented API only/, 'content deploy before deployment evidence');
  await refuses(h.run('postflight'), /deployment response schema is pinned from the documented API only/, 'postflight before deployment evidence');
  assert.equal(h.vercel.cliCalls.length, uploads, 'no content upload'); assert.equal(h.calls.packageCheck, 0, 'the package is not even read');
  h.cleanup();
  // Deployment observed but the file tree still unknown: content stays blocked.
  for (const fileTree of [{prefix: null, uidIsSha1: null}, {prefix: '', uidIsSha1: null}, {prefix: null, uidIsSha1: true}, {prefix: '', uidIsSha1: false}]) {
    const t = harness({schema: {...PINNED, fileTree}});
    await ready(t);
    t.answers.push(COMMIT.slice(0, 12));
    await refuses(t.run('deploy'), /file tree shape is not pinned/, 'file tree ' + JSON.stringify(fileTree));
    assert.equal(t.vercel.cliCalls.length, 2, 'only anchor and sentinel uploaded');
    t.cleanup();
  }
  // A real deployment response that differs from the documented shape: the sentinel is deleted at once; a placeholder
  // anchor is never deleted by the tool (it is production) and stays behind an open incident until the maintainer
  // deletes it in the dashboard and `delete` verifies it gone. The error names the field, never a value.
  const u = harness({schema: SETTINGS_ONLY});
  u.vercel.onDeploy = d => { d.newDeploymentField = 'value-not-printed'; };
  u.answers.push(anchorAnswer);
  await refuses(u.run('anchor'), /undocumented fields \(newDeploymentField\)[\s\S]*NOT VERIFIED[\s\S]*INCIDENT/, 'anchor with an undocumented deployment field');
  assert.equal(liveCount(u.vercel), 1, 'the placeholder anchor stays (production is never deleted by the tool)');
  assert.ok(!readdirSync(join(u.fx.root, INCIDENT_DIR)).some(file => readFileSync(join(u.fx.root, INCIDENT_DIR, file), 'utf8').includes('value-not-printed')), 'no value recorded');
  u.answers.push(anchorAnswer);
  await refuses(u.run('anchor'), /incident/i, 'the open incident blocks a second anchor');
  u.answers.push('sentinel');
  await refuses(u.run('sentinel'), /incident|anchor record/i, 'and the sentinel');
  for (const d of u.vercel.deployments.values()) d.deleted = true;
  u.vercel.project.targets = {};
  assert.equal(await u.run('delete'), true, 'after the dashboard deletion, delete verifies it gone and closes the incident');
  u.cleanup();
  const v = harness({schema: SETTINGS_ONLY});
  await ready(v, {sentinel: false});
  v.vercel.onDeploy = d => { if (d.meta.atlasSentinel) delete d.public; };
  v.answers.push('sentinel');
  await refuses(v.run('sentinel'), /missing public[\s\S]*deleted automatically: deployment dpl_mock0002 deleted and verified/, 'sentinel missing a documented field');
  v.cleanup();
  ok('W4 bootstrap: with settings observed only, preflight, anchor and sentinel run against the configured project (confirmations typed once per run, reused after each upload); content deploy and postflight refuse until deployment and the file tree are pinned; an undocumented deployment field deletes the sentinel and leaves the placeholder anchor behind a blocking incident');
}
{
  // Firewall projectKey identity (maintainer's live diagnostic, 2026-12-16): "<projectId>#<six letters>", 39 characters
  // for a 32-character id. One shared validator for the runtime checker, target.json and the sanitizer's match check:
  // the exact projectId before exactly one "#", a six-ASCII-letter suffix, and (suffix meaning undocumented) the whole
  // key equal to the pinned firewallProjectKey. No startsWith, includes or case-folding.
  assert.equal(firewallProjectKeyProblem(FIREWALL_KEY, PROJECT), null);
  assert.equal(firewallProjectKeyMatches(FIREWALL_KEY, {projectId: PROJECT, firewallProjectKey: FIREWALL_KEY}), true);
  const live32 = 'prj_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4'; // 32 characters, like the live id
  assert.equal(live32.length, 32); assert.equal(`${live32}#AbCdEf`.length, 39);
  assert.equal(firewallProjectKeyProblem(`${live32}#AbCdEf`, live32), null, 'the observed 39-character format passes');
  const otherSuffix = `${PROJECT}#OtherK`;
  const bad = [
    // Wrong project ids.
    ['another project id', 'prj_testproject0002#TestKy', /another project/],
    ['project id with an extra leading character', `x${PROJECT}#TestKy`, /another project/],
    ['project id one character short', `${PROJECT.slice(0, -1)}#TestKy`, /another project/],
    ['project id one character longer', `${PROJECT}1#TestKy`, /another project/],
    ['project id in another case', `${PROJECT.toUpperCase()}#TestKy`, /another project/],
    ['project id containing the expected id', `prj_testproject00011#TestKy`, /another project/],
    ['bare projectId (the PR #63 assumption)', PROJECT, /no "#" separator/],
    // Malformed separators.
    ['no separator', `${PROJECT}TestKy`, /no "#" separator/],
    ['two separators', `${PROJECT}##TestKy`, /more than one "#"/],
    ['separator repeated after the suffix', `${PROJECT}#TestKy#`, /more than one "#"/],
    ['colon instead of #', `${PROJECT}:TestKy`, /no "#" separator/],
    ['slash instead of #', `${PROJECT}/TestKy`, /no "#" separator/],
    ['full-width number sign', `${PROJECT}＃TestKy`, /no "#" separator/],
    ['URL-encoded separator', `${PROJECT}%23TestKy`, /no "#" separator/],
    // Unexpected suffixes.
    ['five-letter suffix', `${PROJECT}#TestK`, /not exactly six ASCII letters/],
    ['seven-letter suffix', `${PROJECT}#TestKyz`, /not exactly six ASCII letters/],
    ['suffix with a digit', `${PROJECT}#Test1y`, /not exactly six ASCII letters/],
    ['suffix with an underscore', `${PROJECT}#Test_y`, /not exactly six ASCII letters/],
    ['suffix with a hyphen', `${PROJECT}#Tes-Ky`, /not exactly six ASCII letters/],
    ['non-ASCII letter suffix', `${PROJECT}#TestKé`, /not exactly six ASCII letters/],
    ['full-width letter suffix', `${PROJECT}#TestKｙ`, /not exactly six ASCII letters/],
    // Extra characters.
    ['leading space', ` ${PROJECT}#TestKy`, /another project/],
    ['trailing space', `${PROJECT}#TestKy `, /not exactly six ASCII letters/],
    ['trailing newline', `${PROJECT}#TestKy\n`, /not exactly six ASCII letters/],
    ['space before separator', `${PROJECT} #TestKy`, /another project/],
    ['space after separator', `${PROJECT}# TestKy`, /not exactly six ASCII letters/],
    ['zero-width space', `${PROJECT}​#TestKy`, /another project/],
    ['NUL character in the suffix', `${PROJECT}#Test\u0000Ky`, /not exactly six ASCII letters/],
    // Missing identifiers.
    ['missing project id', '#TestKy', /no project id before/],
    ['missing suffix', `${PROJECT}#`, /no suffix after/],
    ['only the separator', '#', /no project id before/],
  ];
  for (const [label, key, pattern] of bad) {
    assert.match(firewallProjectKeyProblem(key, PROJECT) || '', pattern, label);
    throwsW(() => checkFirewall({...publishedFirewall(), active: {...publishedActive(), projectKey: key}}, F), pattern, 'checker: ' + label);
    assert.equal(firewallProjectKeyMatches(key, {projectId: PROJECT, firewallProjectKey: FIREWALL_KEY}), false, 'matches: ' + label);
    const printed = matches('firewall', {...publishedFirewall(), active: {...publishedActive(), projectKey: key}}, {projectId: PROJECT, teamId: TEAM, hosts: PROD, firewallProjectKey: FIREWALL_KEY});
    assert.equal(printed.projectId, false, 'sanitizer projectId: ' + label); assert.equal(printed.firewallProjectKey, false, 'sanitizer firewallProjectKey: ' + label);
    assert.equal(printed.teamId, true); assert.equal(printed.hosts, true, 'team and hostname matches unaffected: ' + label);
  }
  for (const [label, value] of [['missing', undefined], ['null', null], ['empty', ''], ['a number', 1], ['a list', [FIREWALL_KEY]], ['an object', {key: FIREWALL_KEY}]]) {
    assert.match(firewallProjectKeyProblem(value, PROJECT), /non-empty text/, label);
    assert.equal(matches('firewall', {...publishedFirewall(), active: {...publishedActive(), projectKey: value}}, {projectId: PROJECT, teamId: TEAM, hosts: PROD, firewallProjectKey: FIREWALL_KEY}).projectId, false, label);
  }
  // A well-formed key that is not the pinned one: the format alone never suffices.
  throwsW(() => checkFirewall({...publishedFirewall(), active: {...publishedActive(), projectKey: otherSuffix}}, F), /differs from the firewallProjectKey pinned/, 'unpinned suffix');
  throwsW(() => checkFirewall({...publishedFirewall(), active: {...publishedActive(), projectKey: `${PROJECT}#testky`}}, F), /differs from the firewallProjectKey pinned/, 'suffix in another case');
  assert.deepEqual(matches('firewall', {...publishedFirewall(), active: {...publishedActive(), projectKey: otherSuffix}}, {projectId: PROJECT, teamId: TEAM, hosts: PROD, firewallProjectKey: FIREWALL_KEY}),
    {projectId: true, firewallProjectKey: false, teamId: true, hosts: true}, 'format true, pinned key false');
  // The pin itself: missing, malformed or for another project fails before any comparison.
  throwsW(() => checkFirewall(publishedFirewall(), {...F, firewallProjectKey: null}), /not pinned; add firewallProjectKey/, 'no pin');
  throwsW(() => checkFirewall(publishedFirewall(), {...F, firewallProjectKey: undefined}), /not pinned/, 'undefined pin');
  throwsW(() => checkFirewall(publishedFirewall(), {...F, firewallProjectKey: PROJECT}), /firewallProjectKey is malformed: .*no "#"/, 'bare id pin');
  throwsW(() => checkFirewall(publishedFirewall(), {...F, firewallProjectKey: 'prj_testproject0002#TestKy'}), /firewallProjectKey is malformed: .*another project/, 'pin for another project');
  throwsW(() => checkFirewall(publishedFirewall(), {...F, projectId: `${PROJECT}#TestKy`}), /contains the "#" separator/, 'configured projectId with a separator');
  assert.equal(firewallProjectKeyMatches(FIREWALL_KEY, {projectId: PROJECT, firewallProjectKey: null}), false, 'no pin never matches');
  // Team ownership and production hostnames stay exact with a valid key.
  throwsW(() => checkFirewall({...publishedFirewall(), active: {...publishedActive(), ownerId: 'team_otheraccount1'}}, F), /another account than the configured teamId/, 'team still exact');
  throwsW(() => checkFirewall({...publishedFirewall(), active: {...publishedActive(), rules: [{...publishedRule(), conditionGroup: [{conditions: [{type: 'host', op: 'eq', value: PROD[0].toUpperCase()}]}]}]}}, F), /no active, valid WAF Deny rule/, 'hostname still exact');
  // Sanitizer: the composite shape keeps only its format; malformed composites are not shown as well-formed.
  assert.equal(sanitize(FIREWALL_KEY, 'projectKey'), '<prj_ id>#<6 letters>');
  for (const key of [PROJECT, `${PROJECT}#TestK`, `${PROJECT}#Test1y`, `${PROJECT}##TestKy`, `${PROJECT}#TestKy `]) assert.equal(sanitize(key, 'projectKey'), '<prj_ id>', JSON.stringify(key));
  assert.equal(sanitize('#TestKy', 'projectKey'), '<string 7>');
  // --expect firewallProjectKey: required for firewall, refused elsewhere, validated against the expected projectId, never echoed.
  const fwArgs = ['--expect', `projectId=${PROJECT}`, '--expect', `teamId=${TEAM}`, '--expect', `host=${PROD[0]}`];
  assert.deepEqual(parseExpect('firewall', [...fwArgs, '--expect', `firewallProjectKey=${FIREWALL_KEY}`]), {projectId: PROJECT, teamId: TEAM, hosts: PROD, firewallProjectKey: FIREWALL_KEY});
  assert.throws(() => parseExpect('firewall', fwArgs), /firewall needs --expect firewallProjectKey/);
  for (const value of [PROJECT, `${PROJECT}#TestK`, `${PROJECT}#Test1y`, `${PROJECT}##TestKy`, '#TestKy', `${PROJECT}#`])
    assert.throws(() => parseExpect('firewall', [...fwArgs, '--expect', `firewallProjectKey=${value}`]), /firewallProjectKey is not a valid prj_ id/, value);
  assert.throws(() => parseExpect('firewall', [...fwArgs, '--expect', 'firewallProjectKey=prj_testproject0002#TestKy']), /must be the expected projectId/);
  assert.throws(() => parseExpect('firewall', [...fwArgs, '--expect', `firewallProjectKey=${FIREWALL_KEY}`, '--expect', `firewallProjectKey=${FIREWALL_KEY}`]), /given twice/);
  assert.throws(() => parseExpect('project', ['--expect', `projectId=${PROJECT}`, '--expect', `teamId=${TEAM}`, '--expect', `firewallProjectKey=${FIREWALL_KEY}`]), /not used for project/);
  const echo = spawnSync(process.execPath, ['scripts/web-candidate-evidence.mjs', 'firewall', ...fwArgs, '--expect', `firewallProjectKey=${PROJECT}#Bad1yy`], {cwd: repo, input: '{}', encoding: 'utf8'});
  assert.equal(echo.status, 2); assert.ok(!echo.stderr.includes('Bad1yy') && !echo.stderr.includes(PROJECT), 'an invalid expected key is not echoed');
  ok(`firewall projectKey identity: one strict validator (exact projectId, one "#", six ASCII letters, equal to the pinned key) in checker and sanitizer; ${bad.length} wrong-id, separator, suffix, extra-character and missing-identifier keys fail in both; team and hostname checks stay exact`);
}
{
  // target.json firewallProjectKey: optional (delete and device-cleanup still run), validated when present;
  // preflight refuses until it is pinned, and refuses a live key that differs from the pin.
  const writeTarget = (h, extra) => writeFileSync(join(h.fx.root, TARGET_CONFIG), JSON.stringify({schema: 'atlas-web-candidate-target/1', projectId: PROJECT, teamId: TEAM, productionHostnames: PROD, ...extra}));
  const unpinned = harness(); writeTarget(unpinned, {});
  assert.equal(deploy.loadTarget(unpinned.fx.root).firewallProjectKey, null);
  await refuses(unpinned.run('preflight'), /firewall projectKey is not pinned/, 'preflight without a pinned key');
  await refuses(unpinned.run('audit'), /firewall projectKey is not pinned/, 'audit (a preflight) without a pinned key');
  await refuses(unpinned.run('delete'), /no live sentinel or candidate deployment/, 'delete loads the unpinned target and reaches its own check'); unpinned.cleanup();
  for (const [label, value, pattern] of [['bare id', PROJECT, /no "#" separator/], ['other project', 'prj_testproject0002#TestKy', /another project/], ['short suffix', `${PROJECT}#Test`, /six ASCII letters/],
    ['trailing space', `${FIREWALL_KEY} `, /six ASCII letters/], ['null', null, /non-empty text/], ['number', 1, /non-empty text/]]) {
    const h = harness(); writeTarget(h, {firewallProjectKey: value});
    throwsW(() => deploy.loadTarget(h.fx.root), pattern, 'target.json ' + label);
    await refuses(h.run('preflight'), /firewallProjectKey must be the exact projectId/, 'preflight with target.json ' + label); h.cleanup();
  }
  const otherPin = harness(); writeTarget(otherPin, {firewallProjectKey: `${PROJECT}#OtherK`});
  await refuses(otherPin.run('preflight'), /differs from the firewallProjectKey pinned/, 'live key differs from the pin'); otherPin.cleanup();
  const extra = harness(); writeTarget(extra, {firewallProjectKey: FIREWALL_KEY, projectKey: FIREWALL_KEY});
  await refuses(extra.run('preflight'), /must have exactly/, 'unknown target field'); extra.cleanup();
  ok('target.json firewallProjectKey: optional for delete, validated when present; preflight and audit refuse without it, with a malformed one, or when the live key differs');
}
{
  // Committed sanitized evidence (docs/release/vercel-evidence/<date>/<label>.json): each file is unedited sanitizer
  // output, and `settings` can be observed only with the complete set for its date, no redacted field name, each
  // passing its validator. Placeholders are filled with test values, which tests the shape and never the values.
  const base = join(repo, 'docs/release/vercel-evidence');
  const LABELS = ['project', 'env', 'domains', 'firewall', 'deployments'];
  const fill = value => {
    if (Array.isArray(value)) return value.filter(item => !(typeof item === 'string' && /^<\d+ more>$/.test(item))).map(fill);
    if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item)]));
    if (typeof value !== 'string') return value;
    const filled = {'<prj_ id>#<6 letters>': FIREWALL_KEY, '<prj_ id>': PROJECT, '<team_ id>': TEAM, '<dpl_ id>': 'dpl_filled0001', '<*.vercel.app host>': PROD[0], '<number>': 1, '<nonzero number>': 1, '<https://vercel.com/ URL>': 'https://vercel.com/x'}[value];
    if (filled !== undefined) return filled;
    const text = value.match(/^<string (\d+)>$/);
    return text ? 'x'.repeat(Number(text[1])) : value;
  };
  const expectedMatches = {
    project: ['projectId', 'teamId'],
    env: [],
    domains: ['projectId', 'hosts'],
    firewall: ['projectId', 'firewallProjectKey', 'teamId', 'hosts'],
    deployments: ['projectId', 'teamId'],
  };
  const validate = {project: body => checkProject(body, P), env: checkEnvs, domains: body => checkDomains(body, {projectId: PROJECT, productionHostnames: PROD}),
    firewall: body => checkFirewall(body, F), deployments: body => checkDeploymentList(body, P)};
  const dates = existsSync(base) ? readdirSync(base).filter(name => /^\d{4}-\d{2}-\d{2}$/.test(name)) : [];
  for (const date of dates) for (const file of readdirSync(join(base, date))) {
    const label = file.replace(/\.json$/, '');
    assert.ok(LABELS.includes(label), `${date}/${file} is one of the five evidence files`);
    const record = JSON.parse(readFileSync(join(base, date, file), 'utf8'));
    assert.deepEqual(Object.keys(record).filter(key => key !== 'matches'), ['evidence', 'sanitizedBy', 'shape'], `${date}/${file} is unedited sanitizer output`);
    if (record.matches !== undefined) assert.ok(Object.values(record.matches).every(value => typeof value === 'boolean'), `${date}/${file} matches are booleans`);
    assert.equal(record.evidence, label); assert.equal(record.sanitizedBy, 'scripts/web-candidate-evidence.mjs');
  }
  const settings = EVIDENCE.settings;
  if (settings.status === 'observed') {
    const folder = join(base, settings.observedOn);
    for (const label of LABELS) {
      const path = join(folder, label + '.json');
      assert.ok(existsSync(path), `settings observed on ${settings.observedOn} needs ${label}.json`);
      const text = readFileSync(path, 'utf8');
      assert.doesNotMatch(text, /"<(?:key \d+|\d+ more|deeper)>"/, `${label}.json has redacted fields or truncated data; review the complete response shape before pinning`);
      const record = JSON.parse(text);
      validate[label](fill(record.shape));
      // Redacted values are never assumed to match: the local --expect check must have printed every match true.
      const fields = expectedMatches[label];
      assert.deepEqual(record.matches, fields.length ? Object.fromEntries(fields.map(key => [key, true])) : undefined,
        `${label}.json needs the exact --expect checks, all true`);
    }
  } else assert.equal(settings.observedOn, null);
  // The fill helper itself: a redacted field name in a project shape fails validation.
  throwsW(() => validate.project(fill({...sanitize(configuredProject()), '<key 1>': true})), /undocumented fields \(<key 1>\)/, 'filled shape with a redacted key');
  assert.ok(validate.project({...configuredProject(), perimeters: []}), 'the observed empty perimeter list is accepted');
  for (const perimeters of [null, {}, [{}]])
    throwsW(() => validate.project({...configuredProject(), perimeters}), /project.perimeters/, 'unobserved perimeters are refused');
  assert.ok(validate.firewall(fill(sanitize(publishedFirewall()))), 'the sanitized published firewall keeps a validatable shape');
  ok(`committed sanitized evidence: ${dates.length} dated folders; settings ${settings.status} (observed only with the complete, unredacted set for its date)`);
}

console.log(`Web candidate deployment tooling (W3): ${cases.length} groups passed (${refusals} refusal scenarios asserted), no Vercel contact.`);
for (const label of cases) console.log('  ok ' + label);

// Pinned Vercel API response schemas for private web candidates, step W3 (docs/release/WEB-CANDIDATE-DESIGN.md
// sections 8 and 15, item 2). Used by scripts/web-candidate-deploy.mjs; tested with mocked fixtures by
// scripts/test-web-candidate-deploy.mjs.
//
// Provenance of every field name below: the official TypeScript SDK that Vercel generates from its OpenAPI
// description, @vercel/sdk 1.28.76 (npm, read 2026-12-15, files src/models/getprojectresponsebody.ts,
// getprojectfrom2.ts, filterprojectenvsop.ts, getprojectdomainsop.ts, getfirewallconfigop.ts, getdeploymentsop.ts,
// getdeploymentresponsebody.ts, listdeploymentaliasesop.ts, filetree.ts, deletedeploymentop.ts), and the help text
// of the Vercel CLI 69.2.0 (npm package `vercel`, help.json). Nothing here was observed from a live Vercel response:
// the documented shape is not proof of the real one (design section 8). EVIDENCE records which groups have been
// confirmed against sanitized, read-only responses that the maintainer produced on BAKA
// (scripts/web-candidate-evidence.mjs); until a group is "observed", every command that relies on it refuses to run.
//
// Reconciled on 2026-12-16 with the maintainer's summary of five read-only responses of the real project (BAKA,
// CLI 69.2.0): project, env, domains, firewall, deployment list. That summary named fields and values but was not
// the complete sanitized output, so `settings` stays `documented` (RELEASE.md section 2a, "Evidence still needed").
// What it changed here: the firewall is read from GET /v1/security/firewall/config (the `/active` path returned 404)
// and its `active: null` envelope fails; hiddenProductionEnvCount must be present and 0; domains must be verified and
// not redirect; a team-owned project (accountId team_...) must be configured with its teamId; a failed production
// deployment is never an anchor; protection fields the response omits need a typed dashboard confirmation.
// Reconciled again on 2026-12-16 with the maintainer's summary of the configured project (W4 dashboard settings done,
// Trusted Sources stored off, firewall Deny rule published): firewall updatedAt text, ownerId the configured team,
// stricter mitigate/condition/IP/pagination fields, no admitting entry anywhere in the firewall. The complete
// settings observations from 2026-12-17 are in docs/release/vercel-evidence/2026-12-17/.
//
// Fail closed throughout: a missing, null, unknown or differently typed field is an error, never "protected" or
// "no bypass". Error messages name fields and counts, never values that could be secrets (for example the keys of
// protectionBypass, which are bypass secrets).
import {WebCandidateError} from './web-candidate.mjs';
import {firewallProjectKeyMatches, firewallProjectKeyProblem} from './web-candidate-identity.mjs';

const fail = message => { throw new WebCandidateError(message); };

export const SDK_SOURCE = '@vercel/sdk 1.28.76 (generated from Vercel OpenAPI), read 2026-12-15';
// The CLI is pinned: its flags and output were read from this version's help text. Another version is refused
// until it is reviewed (deploys of a different CLI could take other flags or print other output).
export const CLI_VERSION = '69.2.0';

// Evidence status per group. `documented`: shape from SDK_SOURCE only. `observed`: confirmed against a sanitized
// read-only response from this project, recorded with the date and the PR that pinned it. Changing a status is a
// reviewed repository change (the maintainer's sanitized output, then a PR); no flag, file or variable does it.
//   settings    project, env, domains, firewall, deployment list: needed by preflight, anchor, sentinel, deploy
//   deployment  single deployment, file tree, aliases, deletion: needed by the content deploy only. The anchor and
//               the sentinel (no application content) run against the documented shape and are deleted at once on
//               any mismatch; their responses are what pins this group.
export const EVIDENCE = Object.freeze({
  settings: Object.freeze({status: 'observed', observedOn: '2026-12-17', pinnedBy: 'https://github.com/baka-arch/human-atlas/pull/65'}),
  deployment: Object.freeze({status: 'documented', observedOn: null, pinnedBy: null}),
  // How the file tree of a prebuilt deployment is rooted (the path prefix before the served files) and whether a
  // file's `uid` is its SHA-1, as @vercel/client uploads it. Both are undocumented; null until observed.
  fileTree: Object.freeze({prefix: null, uidIsSha1: null}),
  // The response for a deleted deployment (GET /v13/deployments/<id>), and what an anonymous caller gets for a
  // live one. The SDK documents a reduced public view for anonymous callers (GetDeploymentResponseBody1), so an
  // anonymous 200 is possible; it fails here until the maintainer reviews the real response (design section 9).
  deletedStatuses: Object.freeze([404]),
  anonymousApiStatuses: Object.freeze([401, 403, 404]),
  // Settings that no documented project-level endpoint returns. Each needs a typed, dated dashboard confirmation on
  // every run. Shareable Links and Deployment Protection Exceptions live on aliases (checkAliases sees them only once a
  // deployment exists), so the project-wide state is confirmed in the dashboard.
  dashboardConfirmations: Object.freeze([
    'Settings > Deployment Protection > Shareable Links: no link exists',
    'Settings > Deployment Protection > Deployment Protection Exceptions: no domain is listed',
  ]),
});

export function requireEvidence(group, schema = EVIDENCE) {
  const entry = schema[group];
  if (!entry || entry.status !== 'observed' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.observedOn || '') || typeof entry.pinnedBy !== 'string' || !entry.pinnedBy)
    fail(`the Vercel ${group} response schema is pinned from the documented API only (${SDK_SOURCE}), not from a real response of this project. ` +
      `Run the read-only evidence commands in RELEASE.md section 2a ("Pinning the Vercel API schema") on BAKA and pin the sanitized result in a reviewed PR first`);
  return entry;
}

// ---- Small strict checkers --------------------------------------------------------------------------------------

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const type = value => value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
const object = (value, what) => { if (!isObject(value)) fail(`${what} must be an object (got ${type(value)})`); return value; };
const array = (value, what) => { if (!Array.isArray(value)) fail(`${what} must be a list (got ${type(value)})`); return value; };
const string = (value, what) => { if (typeof value !== 'string' || !value) fail(`${what} must be non-empty text (got ${type(value)})`); return value; };
const boolean = (value, what) => { if (typeof value !== 'boolean') fail(`${what} must be true or false (got ${type(value)})`); return value; };
const has = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
// Keys outside the documented set fail: an undocumented field may be a new access path.
const knownKeys = (value, known, what) => {
  const unknown = Object.keys(value).filter(key => !known.includes(key));
  if (unknown.length) fail(`${what} has undocumented fields (${unknown.slice(0, 8).join(', ')}); review them before trusting this response`);
};
const exactKeys = (value, allowed, required, what) => {
  knownKeys(value, allowed, what);
  const missing = required.filter(key => !has(value, key));
  if (missing.length) fail(`${what} is missing ${missing.join(', ')}`);
};
// A field that must be absent, null or empty. Anything else is a configured access path.
const absentOrEmpty = (value, what) => {
  if (value === undefined || value === null) return;
  if (Array.isArray(value) && !value.length) return;
  if (isObject(value) && !Object.keys(value).length) return;
  fail(`${what} is set (${type(value)}${Array.isArray(value) ? ' of ' + value.length : isObject(value) ? ' with ' + Object.keys(value).length + ' entries' : ''}); it must be absent or empty`);
};
export const HOST = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;
const PROTECTION_TYPES = ['all', 'all_except_custom_domains', 'preview', 'prod_deployment_urls_and_all_previews'];

// ---- Project: GET /v9/projects/{idOrName} -----------------------------------------------------------------------

export const PROJECT_KEYS = Object.freeze(('accountId alias analytics appliedCve55182Migration autoAssignCustomDomains autoAssignCustomDomainsUpdatedBy ' +
  'autoExposeSystemEnvs avatar avatarDarkMode blobs buildCommand commandForIgnoringBuildStep concurrencyBucketName connectBuildsEnabled ' +
  'connectConfigurationId connectConfigurations createdAt creator crons customEnvironments customerSupportCodeVisibility dataCache ' +
  'defaultResourceConfig deploymentExpiration deploymentPolicy devCommand directoryListing dismissedToasts enableAffectedProjectsDeployments ' +
  'enableExternalRewriteCaching enablePreviewFeedback enableProductionFeedback env expiration features framework gitComments gitForkProtection ' +
  'gitLFS gitProviderOptions hasActiveBranches hasDeployments id installCommand integrations internalRoutes ipBuckets jobs lastAliasRequest ' +
  'lastRollbackTarget latestDeployments link live microfrontends name nodeVersion oidcTokenConfig optionsAllowlist outputDirectory ' +
  'passiveConnectConfigurationId passport passwordProtection paused perimeters permissions previewDeploymentSuffix previewDeploymentsDisabled ' +
  'productionDeploymentsFastLane protectedSourcemaps protectionBypass protectionConfig resourceConfig rollbackDescription rollingRelease ' +
  'rootDirectory sandbox security serverlessFunctionRegion serverlessFunctionZeroConfigFailover services skewProtectionAllowedDomains ' +
  'skewProtectionBoundaryAt skewProtectionMaxAge skipGitConnectDuringLink sourceFilesOutsideRootDirectory speedInsights ssoProtection staticIps ' +
  'targets tier tracing transferCompletedAt transferStartedAt transferToAccountId transferredFromAccountId trustedIps trustedSources updatedAt ' +
  'usageStatus v0 v0Created vercelFlags webAnalytics').split(' '));

// Returns the facts the later steps use: current production deployment id (or null) and a settings snapshot with
// no secret values.
// Protection fields that the SDK marks optional without saying what their absence means. Absent (not merely null or
// empty) is never read as "off": each one then needs a typed, dated dashboard confirmation in that run (preflight).
export const UNREPORTED_CONFIRMATIONS = Object.freeze({
  passwordProtection: 'Settings > Deployment Protection > Password Protection: off',
  trustedIps: 'Settings > Deployment Protection > Trusted IPs: off, no address listed',
  optionsAllowlist: 'Settings > Deployment Protection > OPTIONS Allowlist: off, no path listed',
  protectionBypass: 'Settings > Deployment Protection > Protection Bypass for Automation: no secret exists',
  security: 'Firewall > Configure: no System Bypass Rule (firewall bypass IP address) exists',
  skewProtectionAllowedDomains: 'Project Settings: Skew Protection lists no allowed domain',
});

// `teamId`: from target.json. A project whose accountId is a team id (team_...) must be configured with that team.
export function checkProject(project, {projectId, teamId = null}) {
  object(project, 'the project');
  knownKeys(project, PROJECT_KEYS, 'the project');
  if (string(project.id, 'project.id') !== projectId) fail('the API returned another project than the configured one');
  string(project.name, 'project.name');
  const accountId = string(project.accountId, 'project.accountId');
  if (teamId ? accountId !== teamId : accountId.startsWith('team_'))
    fail(teamId ? 'the project belongs to another account than the configured teamId' : 'the project belongs to a team (accountId team_...); set teamId in target.json so every request is scoped to it');
  const confirmsReportedSetting = key => key === 'security' ? has(project.security ?? {}, 'firewallBypassIps') : has(project, key);
  const unreported = Object.keys(UNREPORTED_CONFIRMATIONS).filter(key => !confirmsReportedSetting(key)).map(key => UNREPORTED_CONFIRMATIONS[key]);

  // Vercel Authentication on All Deployments (production domains and generated URLs).
  const sso = object(project.ssoProtection, 'project.ssoProtection (Vercel Authentication)');
  exactKeys(sso, ['deploymentType', 'april2026SecurityIncidentMigrationAppliedFrom', 'cve55182MigrationAppliedFrom'], ['deploymentType'], 'project.ssoProtection');
  if (sso.deploymentType !== 'all') fail(`Vercel Authentication covers "${String(sso.deploymentType)}", not "all" deployments (Standard Protection leaves production domains public)`);
  for (const key of ['april2026SecurityIncidentMigrationAppliedFrom', 'cve55182MigrationAppliedFrom'])
    if (has(sso, key) && sso[key] !== null && !PROTECTION_TYPES.includes(sso[key])) fail(`project.ssoProtection.${key} has an undocumented value`);

  // Methods that would admit someone other than the signed-in owner: all absent or empty.
  absentOrEmpty(project.passwordProtection, 'project.passwordProtection (Password Protection)');
  absentOrEmpty(project.trustedIps, 'project.trustedIps (Trusted IPs)');
  if (project.optionsAllowlist !== undefined && project.optionsAllowlist !== null) {
    exactKeys(object(project.optionsAllowlist, 'project.optionsAllowlist'), ['paths'], ['paths'], 'project.optionsAllowlist');
    if (array(project.optionsAllowlist.paths, 'project.optionsAllowlist.paths').length) fail('the OPTIONS Allowlist lists paths; it must be empty');
  }
  if (project.protectionBypass !== undefined) {
    const entries = Object.values(object(project.protectionBypass, 'project.protectionBypass'));
    if (entries.length) fail(`project.protectionBypass holds ${entries.length} bypass (scopes: ${[...new Set(entries.map(entry => isObject(entry) ? String(entry.scope) : type(entry)))].join(', ')}); Protection Bypass for Automation and integration bypasses must not exist`);
  }
  if (project.security !== undefined) {
    const security = object(project.security, 'project.security');
    absentOrEmpty(security.firewallBypassIps, 'project.security.firewallBypassIps (WAF bypass addresses)');
  }
  absentOrEmpty(project.skewProtectionAllowedDomains, 'project.skewProtectionAllowedDomains');

  // Trusted Sources: only the documented platform default may remain (design section 8). The SDK documents
  // enableVercelCiSameRepository as "defaults to enabled when not stored", so it must be stored and false; other
  // projects and OIDC providers must be absent. How the self (same project) default is represented is not
  // documented, so any project entry fails until a real response pins it.
  const trusted = object(project.trustedSources, 'project.trustedSources (Trusted Sources)');
  exactKeys(trusted, ['enableVercelCiSameRepository', 'oidcProviders', 'projects'], ['enableVercelCiSameRepository'], 'project.trustedSources');
  if (trusted.enableVercelCiSameRepository !== false) fail('Trusted Sources: "Vercel CI same repository" access is not explicitly off (the API documents it as on when not stored)');
  absentOrEmpty(trusted.oidcProviders, 'project.trustedSources.oidcProviders (external OIDC providers)');
  absentOrEmpty(trusted.projects, 'project.trustedSources.projects (trusted projects)');

  // Git disconnected (no Git deployments, no deploy hooks); Git Fork Protection kept on as a second layer.
  if (project.link !== undefined) fail('the project is connected to a Git repository (project.link is present); disconnect it before any candidate (design decision 2)');
  if (boolean(project.gitForkProtection, 'project.gitForkProtection') !== true) fail('Git Fork Protection is off');
  absentOrEmpty(project.env, 'project.env (environment variables)');
  if (has(project, 'perimeters') && array(project.perimeters, 'project.perimeters').length)
    fail('project.perimeters is configured; only the observed empty list is supported');
  if (project.connectConfigurations !== undefined) absentOrEmpty(project.connectConfigurations, 'project.connectConfigurations');
  if (project.paused === true) fail('the project is paused');
  // Observed 2026-12-16: directoryListing false, protectedSourcemaps true. Both are required as observed.
  if (boolean(project.directoryListing, 'project.directoryListing') !== false) fail('Directory Listing is on (Settings > Advanced)');
  if (boolean(project.protectedSourcemaps, 'project.protectedSourcemaps') !== true) fail('Protected Source Maps is off');
  // OIDC token issuance (observed enabled, issuer "team") is recorded, not gated: candidates have no build or function
  // that could receive or forward a token, and Trusted Sources above admits no other caller.
  let oidc = 'absent';
  if (project.oidcTokenConfig !== undefined && project.oidcTokenConfig !== null) {
    const config = object(project.oidcTokenConfig, 'project.oidcTokenConfig');
    exactKeys(config, ['enabled', 'issuerMode'], [], 'project.oidcTokenConfig');
    if (has(config, 'issuerMode') && !['team', 'global'].includes(config.issuerMode)) fail('project.oidcTokenConfig.issuerMode has an undocumented value');
    oidc = `${has(config, 'enabled') ? boolean(config.enabled, 'project.oidcTokenConfig.enabled') : 'unset'}/${config.issuerMode ?? 'unset'}`;
  }

  // Current production target. Observed 2026-12-16: a failed (ERROR) production deployment from the old Git setup.
  // It is reported as it is; only a READY deployment carrying this tool's anchor metadata ever counts as the anchor.
  let production = null;
  if (project.targets !== undefined && project.targets !== null) {
    const targets = object(project.targets, 'project.targets');
    knownKeys(targets, ['production', 'preview', 'staging'], 'project.targets');
    if (targets.production !== undefined && targets.production !== null) {
      const target = object(targets.production, 'project.targets.production');
      production = {id: string(target.id, 'project.targets.production.id'), meta: target.meta === undefined ? {} : object(target.meta, 'project.targets.production.meta'),
        readyState: string(target.readyState, 'project.targets.production.readyState'), url: string(target.url, 'project.targets.production.url')};
    }
  }
  const reported = key => has(project, key) ? undefined : 'not reported (dashboard confirmation)';
  return {production, unreported, snapshot: {projectId, teamId, ssoProtection: 'all', passwordProtection: reported('passwordProtection') || 'none',
    trustedIps: reported('trustedIps') || 'none', optionsAllowlist: reported('optionsAllowlist') || 'empty', protectionBypass: reported('protectionBypass') || 'none',
    trustedSources: 'vercel-ci-same-repository off, no projects, no OIDC providers', git: 'disconnected',
    gitForkProtection: true, projectEnv: 'none', directoryListing: false, protectedSourcemaps: true, oidcTokenConfig: oidc,
    productionDeployment: production?.id || null, productionState: production?.readyState || null}};
}

// ---- Environment variables: GET /v10/projects/{idOrName}/env ----------------------------------------------------

export function checkEnvs(body) {
  object(body, 'the environment variable list');
  knownKeys(body, ['envs', 'pagination', 'hiddenProductionEnvCount'], 'the environment variable list');
  if (array(body.envs, 'envs').length) fail(`the project has ${body.envs.length} environment variables; candidates use none`);
  // Documented as a required number and observed as a number on 2026-12-16 (value not shared): it must be exactly 0.
  if (!has(body, 'hiddenProductionEnvCount')) fail('the environment variable list does not report hiddenProductionEnvCount; hidden production variables cannot be ruled out');
  if (typeof body.hiddenProductionEnvCount !== 'number') fail(`hiddenProductionEnvCount must be a number (got ${type(body.hiddenProductionEnvCount)})`);
  if (body.hiddenProductionEnvCount !== 0) fail('the project has hidden production environment variables');
  if (body.pagination !== undefined && body.pagination !== null && object(body.pagination, 'pagination').next !== null && body.pagination.next !== undefined)
    fail('the environment variable list has more pages than expected');
  return {envs: 0, hiddenProductionEnvCount: 0};
}

// ---- Domains: GET /v9/projects/{idOrName}/domains ---------------------------------------------------------------

const DOMAIN_KEYS = ['apexName', 'createdAt', 'customEnvironmentId', 'gitBranch', 'name', 'projectId', 'redirect', 'redirectStatusCode', 'updatedAt', 'verification', 'verified'];
export function checkDomains(body, {projectId, productionHostnames}) {
  object(body, 'the domain list');
  knownKeys(body, ['domains', 'pagination'], 'the domain list');
  if (body.pagination !== undefined) {
    knownKeys(object(body.pagination, 'pagination'), ['count', 'next', 'prev'], 'the domain list pagination');
    if (body.pagination.next !== null && body.pagination.next !== undefined) fail('the domain list has more pages than expected');
  }
  const names = [];
  for (const [index, domain] of array(body.domains, 'domains').entries()) {
    exactKeys(object(domain, `domains[${index}]`), DOMAIN_KEYS, ['name', 'projectId', 'verified', 'apexName'], `domains[${index}]`);
    if (domain.projectId !== projectId) fail(`domains[${index}] belongs to another project`);
    if (!HOST.test(string(domain.name, `domains[${index}].name`))) fail(`domains[${index}].name is not a host name`);
    for (const key of ['gitBranch', 'customEnvironmentId']) if (domain[key] !== undefined && domain[key] !== null) fail(`domain ${domain.name} is assigned to a ${key === 'gitBranch' ? 'Git branch' : 'custom environment'}`);
    // Observed 2026-12-16: verified true, redirect null. A redirecting domain serves no deployment and could point anywhere.
    if (domain.verified !== true) fail(`domain ${domain.name} is not verified`);
    if (domain.redirect !== undefined && domain.redirect !== null) fail(`domain ${domain.name} redirects elsewhere`);
    if (domain.redirectStatusCode !== undefined && domain.redirectStatusCode !== null) fail(`domain ${domain.name} has a redirect status code`);
    names.push(domain.name);
  }
  const want = [...productionHostnames].sort(), got = [...names].sort();
  if (want.join(',') !== got.join(',')) fail(`the project's domains (${got.join(', ') || 'none'}) differ from the configured production hostnames (${want.join(', ')})`);
  return {domains: got};
}

// ---- WAF: GET /v1/security/firewall/config?projectId= -----------------------------------------------------------
//
// Observed 2026-12-16: GET /v1/security/firewall/config/active returned 404 (the SDK documents that path as
// /config/{configVersion}; whether "active" is accepted once a configuration exists is not documented), and
// GET /v1/security/firewall/config returned {"active": null, "draft": null, "versions": []} (documented as
// getSecurityFirewallConfig). A null `active` means no published firewall configuration, so no WAF Deny rule: it
// fails, and so does an unpublished draft (it could replace the published rules with one click).
export function checkFirewall(body, {projectId, firewallProjectKey = null, productionHostnames, teamId = null}) {
  object(body, 'the firewall configuration');
  exactKeys(body, ['active', 'draft', 'versions'], ['active', 'draft', 'versions'], 'the firewall configuration');
  array(body.versions, 'the firewall configuration versions');
  if (body.active === null) fail('the project has no published firewall configuration (active is null), so no WAF Deny rule protects the production hostnames; create and publish it (RELEASE.md section 2a, W4 dashboard settings)');
  if (body.draft !== null) fail('the firewall has unpublished changes (a draft); publish or discard them in Firewall > Review Changes, then run preflight again');
  return checkFirewallConfig(object(body.active, 'the active firewall configuration'), {projectId, firewallProjectKey, productionHostnames, teamId});
}

const FIREWALL_KEYS = ['botIdEnabled', 'botIdRoutes', 'changes', 'conditions', 'crs', 'firewallEnabled', 'id', 'ips', 'logHeaders', 'managedRules', 'ownerId', 'projectKey', 'rules', 'rulesets', 'updatedAt', 'version'];
const RULE_KEYS = ['action', 'active', 'conditionGroup', 'description', 'id', 'name', 'valid', 'validationErrors'];
const MITIGATE_KEYS = ['action', 'actionDuration', 'bypassSystem', 'logHeaders', 'rateLimit', 'redirect'];
const CONDITION_KEYS = ['key', 'neg', 'op', 'type', 'value'];
const IP_KEYS = ['action', 'hostname', 'id', 'ip', 'notes'];
// Actions that let a request through instead of stopping it. An active rule (custom, managed or ruleset) with one
// of them fails wherever it appears: its precedence over the Deny rule is not documented.
const ADMITTING = ['allow', 'bypass'];
// Walks managed rules, the custom ruleset (crs) and rulesets, whose shapes vary by feature, for an active entry whose
// action (or action.mitigate.action) admits requests or skips system mitigations.
function noAdmittingEntries(value, what, depth = 0) {
  if (depth > 8) fail(`${what} is nested too deeply to review`);
  if (Array.isArray(value)) { value.forEach((item, index) => noAdmittingEntries(item, `${what}[${index}]`, depth + 1)); return; }
  if (!isObject(value)) return;
  const verb = typeof value.action === 'string' ? value.action : isObject(value.action) && isObject(value.action.mitigate) ? value.action.mitigate.action : undefined;
  if (value.active === true && ADMITTING.includes(verb)) fail(`${what} is an active ${verb} entry; no firewall entry may admit requests`);
  if (value.active === true && isObject(value.action) && isObject(value.action.mitigate) && value.action.mitigate.bypassSystem === true) fail(`${what} skips the system mitigations (bypassSystem)`);
  for (const [key, item] of Object.entries(value)) if (key !== 'action') noAdmittingEntries(item, `${what}.${key}`, depth + 1);
}
// The production hostnames must be denied by an active, valid custom rule whose every condition group is a plain
// host match (eq one hostname, or inc a list), not negated. No IP rule or custom rule may bypass the firewall.
// Reconciled with the maintainer's 2026-12-16 summary of the published configuration (complete sanitized output still
// pending): updatedAt a string (as the SDK documents), ips [] and changes [], one rule active and valid with
// validationErrors null, mitigate.action deny with actionDuration, rateLimit and redirect null, one condition
// {type host, op eq, value <the production hostname>}.
export function checkFirewallConfig(body, {projectId, firewallProjectKey = null, productionHostnames, teamId = null}) {
  object(body, 'the active firewall configuration');
  exactKeys(body, FIREWALL_KEYS, ['changes', 'firewallEnabled', 'id', 'ips', 'ownerId', 'projectKey', 'rules', 'updatedAt', 'version'], 'the active firewall configuration');
  string(body.id, 'the firewall configuration id');
  // Project identity (scripts/web-candidate-identity.mjs): the live projectKey is "<projectId>#<six letters>"
  // (observed 2026-12-16), with the exact configured projectId before the one "#" and a six-ASCII-letter suffix whose
  // meaning Vercel does not document, so it must also equal, exactly, the full key the maintainer pinned in
  // target.json (firewallProjectKey). The sanitized evidence shows it as "<prj_ id>#<6 letters>" with the --expect
  // projectId and firewallProjectKey matches true.
  if (typeof projectId !== 'string' || !projectId) fail('the configured projectId is required to check the firewall configuration');
  const projectKey = string(body.projectKey, 'the firewall projectKey');
  const keyProblem = firewallProjectKeyProblem(projectKey, projectId);
  if (keyProblem) fail(keyProblem);
  if (firewallProjectKey === null || firewallProjectKey === undefined) fail('the firewall projectKey is not pinned; add firewallProjectKey (the exact observed "<projectId>#<suffix>") to target.json (RELEASE.md section 2a)');
  const pinProblem = firewallProjectKeyProblem(firewallProjectKey, projectId);
  if (pinProblem) fail(`target.json firewallProjectKey is malformed: ${pinProblem}`);
  if (!firewallProjectKeyMatches(projectKey, {projectId, firewallProjectKey})) fail('the firewall projectKey differs from the firewallProjectKey pinned in target.json');
  string(body.updatedAt, 'the firewall updatedAt');
  if (typeof body.version !== 'number' || !Number.isInteger(body.version)) fail(`the firewall version must be a whole number (got ${type(body.version)})`);
  // Team ownership: a configuration owned by another account is not this project's firewall.
  const ownerId = string(body.ownerId, 'the firewall ownerId');
  if (teamId ? ownerId !== teamId : ownerId.startsWith('team_')) fail(teamId ? 'the firewall configuration belongs to another account than the configured teamId' : 'the firewall configuration belongs to a team; set teamId in target.json');
  if (boolean(body.firewallEnabled, 'firewallEnabled') !== true) fail('the firewall is disabled');
  array(body.changes, 'the firewall changes');
  // Top-level `conditions` (rules without an action) are documented without their meaning: none may exist.
  absentOrEmpty(body.conditions, 'the firewall conditions (undocumented meaning)');
  for (const key of ['managedRules', 'crs', 'rulesets']) if (body[key] !== undefined) noAdmittingEntries(body[key], `firewall ${key}`);
  for (const [index, ip] of array(body.ips, 'ips').entries()) {
    exactKeys(object(ip, `firewall IP rule ${index}`), IP_KEYS, ['action', 'hostname', 'id', 'ip'], `firewall IP rule ${index}`);
    if (ip.action !== 'deny') fail(`firewall IP rule ${index} is "${String(ip.action)}", not deny (a bypass or challenge rule could admit requests)`);
  }
  const denied = new Set();
  for (const [index, rule] of array(body.rules, 'rules').entries()) {
    exactKeys(object(rule, `rules[${index}]`), RULE_KEYS, ['action', 'active', 'conditionGroup', 'id', 'name', 'valid'], `rules[${index}]`);
    boolean(rule.active, `rules[${index}].active`);
    boolean(rule.valid, `rules[${index}].valid`);
    if (rule.valid === true && rule.validationErrors !== undefined && rule.validationErrors !== null) fail(`rules[${index}] is valid but reports validation errors`);
    const action = object(rule.action, `rules[${index}].action`);
    knownKeys(action, ['mitigate'], `rules[${index}].action`);
    const mitigate = action.mitigate === undefined ? {} : object(action.mitigate, `rules[${index}].action.mitigate`);
    knownKeys(mitigate, MITIGATE_KEYS, `rules[${index}].action.mitigate`);
    const verb = mitigate.action;
    if (rule.active === true && ADMITTING.includes(verb)) fail(`firewall rule "${rule.name}" ${verb === 'bypass' ? 'bypasses the firewall' : 'allows requests'}`);
    if (rule.active === true && mitigate.bypassSystem === true) fail(`firewall rule "${rule.name}" skips the system mitigations (bypassSystem)`);
    if (rule.active !== true || rule.valid !== true || verb !== 'deny') continue;
    // A Deny rule counts only as a plain, permanent deny: no rate limit, redirect or time-limited action.
    if (['rateLimit', 'redirect', 'actionDuration'].some(key => mitigate[key] !== undefined && mitigate[key] !== null)) continue;
    const hosts = [];
    let plain = true;
    for (const group of array(rule.conditionGroup, `rules[${index}].conditionGroup`)) {
      const conditions = array(object(group, 'condition group').conditions, 'conditions');
      knownKeys(group, ['conditions'], `rules[${index}] condition group`);
      if (conditions.length !== 1) { plain = false; break; }
      const [condition] = conditions;
      if (!isObject(condition)) { plain = false; break; }
      knownKeys(condition, CONDITION_KEYS, `rules[${index}] condition`);
      if (condition.type !== 'host' || condition.neg === true || condition.key !== undefined) { plain = false; break; }
      // Exact, case-sensitive host comparison with the configured production hostnames (lower-case DNS names).
      if (condition.op === 'eq' && typeof condition.value === 'string') hosts.push(condition.value);
      else if (condition.op === 'inc' && Array.isArray(condition.value) && condition.value.every(value => typeof value === 'string')) hosts.push(...condition.value);
      else { plain = false; break; }
    }
    if (plain && rule.conditionGroup.length) for (const host of hosts) denied.add(host);
  }
  const missing = productionHostnames.filter(host => !denied.has(host));
  if (missing.length) fail(`no active, valid WAF Deny rule matches the production hostnames ${missing.join(', ')} by host alone`);
  return {firewall: 'enabled', deniedHosts: [...productionHostnames].sort()};
}

// ---- Deployment list: GET /v7/deployments?projectId= ------------------------------------------------------------

export const LIST_KEYS = Object.freeze(('aliasAssigned aliasError attribution buildingAt checks checksConclusion checksState connectBuildsEnabled ' +
  'connectConfigurationId created createdAt creator customEnvironment defaultRoute deleted errorCode errorMessage expiration gitSource id ' +
  'inspectorUrl isRollbackCandidate manualProvisioning meta name oomReport ownerId passiveConnectConfigurationId platform prebuilt projectId ' +
  'projectSettings proposedExpiration ready readyState readySubstate seatBlock softDeletedByRetention source state target team type uid undeleted url').split(' '));
const READY_STATES = ['BLOCKED', 'BUILDING', 'CANCELED', 'DELETED', 'ERROR', 'INITIALIZING', 'QUEUED', 'READY'];
export function checkDeploymentList(body, {projectId, teamId = null}) {
  exactKeys(object(body, 'the deployment list'), ['deployments', 'pagination'], ['deployments', 'pagination'], 'the deployment list');
  const pagination = object(body.pagination, 'pagination');
  // Observed 2026-12-16 (summary): deployments [], pagination.next null and pagination.prev null.
  knownKeys(pagination, ['count', 'next', 'prev'], 'the deployment list pagination');
  if (pagination.next !== null && typeof pagination.next !== 'number') fail('pagination.next must be a number or null');
  if (has(pagination, 'prev') && pagination.prev !== null && typeof pagination.prev !== 'number') fail('pagination.prev must be a number or null');
  return array(body.deployments, 'deployments').map((item, index) => {
    exactKeys(object(item, `deployments[${index}]`), LIST_KEYS, ['uid', 'url', 'projectId', 'readyState', 'createdAt'], `deployments[${index}]`);
    if (item.projectId !== projectId) fail(`deployments[${index}] belongs to another project`);
    // Observed 2026-12-16: both uid and id (dpl_), ownerId and team.id (team_).
    if (has(item, 'id') && item.id !== item.uid) fail(`deployments[${index}] has different id and uid`);
    if (teamId) {
      if (has(item, 'ownerId') && item.ownerId !== teamId) fail(`deployments[${index}] belongs to another account`);
      if (isObject(item.team) && has(item.team, 'id') && item.team.id !== teamId) fail(`deployments[${index}] belongs to another team`);
    }
    if (!READY_STATES.includes(item.readyState)) fail(`deployments[${index}].readyState is undocumented`);
    if (item.target !== undefined && item.target !== null && !['production', 'staging'].includes(item.target)) fail(`deployments[${index}].target is undocumented`);
    const meta = item.meta === undefined ? {} : object(item.meta, `deployments[${index}].meta`);
    return {id: string(item.uid, 'uid'), url: string(item.url, 'url'), target: item.target ?? null, readyState: item.readyState, createdAt: item.createdAt, meta};
  }).concat(pagination.next === null ? [] : [{more: pagination.next}]);
}

// ---- One deployment: GET /v13/deployments/{idOrUrl} -------------------------------------------------------------

export const DEPLOYMENT_KEYS = Object.freeze(('alias aliasAssigned aliasAssignedAt aliasError aliasFinal aliasWarning alwaysRefuseToBuild atproto ' +
  'attribution autoAssignCustomDomains automaticAliases bootedAt build buildArtifactUrls buildContainerFinishedAt buildErrorAt buildSkipped ' +
  'buildingAt builds canceledAt checks checksConclusion checksState config connectBuildsEnabled connectConfigurationId createdAt createdIn creator ' +
  'crons customEnvironment defaultRoute deletedAt duration env errorCode errorLink errorMessage errorStep flags functions gitRepo gitSource id ' +
  'images initReadyAt inspectorUrl integrations isFirstBranchDeployment isInConcurrentBuildsQueue isInSystemBuildsQueue isInstantStatic lambdas ' +
  'manualProvisioning meta microfrontends monorepoManager name nodeVersion oidcTokenClaims oomReport originCacheRegion ownerId ' +
  'passiveConnectConfigurationId passiveRegions plan platform prebuilt previewCommentsEnabled project projectId projectSettings public ready ' +
  'readyState readyStateReason readySubstate regions resourceConfig routes seatBlock services softDeletedByRetention source status target team ' +
  'type undeletedAt url userAliases userConfiguredDeploymentId version').split(' '));
const VERCEL_APP = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.vercel\.app$/;

// The SDK describes this as a partial Build record. The BAKA instant-static anchor
// returned one root record with no function outputs. Other deployments keep the empty-list rule.
function checkDeploymentLambdas(body, kind) {
  if (body.lambdas == null) return;
  const records = array(body.lambdas, 'deployment.lambdas');
  if (!records.length) return;
  if (kind !== 'anchor' || body.isInstantStatic !== true || body.type !== 'LAMBDAS' ||
      body.readySubstate !== 'PROMOTED' || body.functions !== null || body.routes !== null || records.length !== 1)
    fail('deployment.lambdas must be empty except for the single instant-static production anchor build record');
  absentOrEmpty(body.services, 'deployment.services on the instant-static anchor');
  absentOrEmpty(body.builds, 'deployment.builds on the instant-static anchor');
  const record = object(records[0], 'deployment.lambdas[0]');
  const required = ['id', 'entrypoint', 'readyState', 'output'];
  exactKeys(record, [...required, 'createdAt', 'readyStateAt'], required, 'deployment.lambdas[0]');
  string(record.id, 'deployment.lambdas[0].id');
  if (record.entrypoint !== '.' || record.readyState !== 'READY' || array(record.output, 'deployment.lambdas[0].output').length)
    fail('deployment.lambdas[0] must be the READY root build record with no function outputs');
  for (const key of ['createdAt', 'readyStateAt'])
    if (has(record, key) && (!Number.isSafeInteger(record[key]) || record[key] < 0))
      fail(`deployment.lambdas[0].${key} must be a nonnegative timestamp`);
}

function countEnvironmentNames(value, scope) {
  const names = new Set();
  for (const [index, name] of array(value, scope).entries()) {
    if (typeof name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name))
      fail(`${scope} has a malformed entry at index ${index}; expected a bare name without an assignment`);
    if (names.has(name)) fail(`${scope} has a duplicate name at index ${index}`);
    names.add(name);
  }
  return names.size;
}

function checkDeploymentEnvironment(body) {
  const runtimeScope = 'deployment.env (environment variables)';
  const buildScope = 'deployment.build.env (build environment variables)';
  const runtimeCount = body.env == null ? 0 : countEnvironmentNames(body.env, runtimeScope);
  let buildCount = 0;
  if (body.build != null) {
    const build = object(body.build, 'deployment.build');
    exactKeys(build, ['env'], ['env'], 'deployment.build');
    buildCount = countEnvironmentNames(build.env, buildScope);
  }
  // BAKA recorded complete name lists for the anchor. A name alone cannot establish how
  // Vercel populated either scope or whether credential-bearing entries are accessible.
  // Keep both scopes closed until the source and exposure of the entries are established.
  const blockers = [];
  if (runtimeCount) blockers.push(`${runtimeScope} is nonempty (${runtimeCount} unreviewed names)`);
  if (buildCount) blockers.push(`${buildScope} is nonempty (${buildCount} unreviewed names)`);
  if (blockers.length) fail(blockers.join('; ') + '; exact names and provider provenance must be reviewed for each scope');
}

// `expect`: {kind: 'anchor'|'sentinel'|'candidate', meta, productionHostnames}. Returns the hostnames the sweep
// must cover. A preview must have no production target and hold no production hostname; the anchor must be
// production. Every deployment must be READY, prebuilt (no remote build), not public (no /_src) and carry exactly
// the expected metadata, no functions, no environment and no user-chosen aliases.
export function checkDeployment(body, {projectId, kind, meta, productionHostnames}) {
  object(body, 'the deployment');
  knownKeys(body, DEPLOYMENT_KEYS, 'the deployment');
  for (const key of ['id', 'url', 'projectId', 'readyState', 'public', 'target'])
    if (!has(body, key) && key !== 'target') fail(`the deployment is missing ${key}`);
  if (body.projectId !== projectId) fail('the deployment belongs to another project');
  if (body.readyState !== 'READY') fail(`the deployment is ${String(body.readyState)}, not READY`);
  if (body.public !== false) fail('the deployment is public (its source would be readable at /_src)');
  if (body.prebuilt !== true) fail('the deployment was not created from the prebuilt output');
  for (const key of ['functions', 'crons', 'gitSource', 'gitRepo', 'customEnvironment']) absentOrEmpty(body[key], `deployment.${key}`);
  checkDeploymentLambdas(body, kind);
  checkDeploymentEnvironment(body);
  const gotMeta = body.meta === undefined ? {} : object(body.meta, 'deployment.meta');
  if (JSON.stringify(Object.entries(gotMeta).sort()) !== JSON.stringify(Object.entries(meta).sort())) fail('the deployment metadata differs from what this run set');
  const target = body.target ?? null;
  if (kind === 'anchor' ? target !== 'production' : target !== null) fail(`the ${kind} deployment has target ${target === null ? 'preview' : target}, not ${kind === 'anchor' ? 'production' : 'preview'}`);
  if (kind !== 'anchor' && body.readySubstate !== undefined && body.readySubstate !== 'STAGED' && body.readySubstate !== null)
    fail(`the ${kind} deployment has substate ${String(body.readySubstate)}; a preview never serves production traffic`);
  absentOrEmpty(body.userAliases, 'deployment.userAliases');
  const hosts = [body.url, ...array(body.alias ?? [], 'deployment.alias'), ...array(body.automaticAliases ?? [], 'deployment.automaticAliases')].map(String);
  const generated = [...new Set(hosts)];
  for (const host of generated) {
    if (productionHostnames.includes(host)) { if (kind !== 'anchor') fail(`the ${kind} deployment holds the production hostname ${host}`); continue; }
    if (!VERCEL_APP.test(host)) fail(`the ${kind} deployment holds the alias ${host}, which is not a generated vercel.app URL`);
  }
  if (kind === 'anchor') {
    const missing = productionHostnames.filter(host => !generated.includes(host));
    if (missing.length) fail(`the anchor does not hold the production hostnames ${missing.join(', ')}`);
  }
  const inspector = body.inspectorUrl === undefined || body.inspectorUrl === null ? null : string(body.inspectorUrl, 'deployment.inspectorUrl');
  if (inspector && !/^https:\/\/vercel\.com\/[A-Za-z0-9._~\-/]+$/.test(inspector)) fail('deployment.inspectorUrl is not a vercel.com dashboard URL');
  return {id: string(body.id, 'deployment.id'), url: body.url, target, hosts: generated.filter(host => !productionHostnames.includes(host)), inspectorUrl: inspector};
}

// ---- Aliases: GET /v2/deployments/{id}/aliases ------------------------------------------------------------------

// Per-alias protection bypasses are where Shareable Links ("shareable-link"), access grants ("user",
// "email_invite") and Deployment Protection Exceptions ("alias-protection-override") appear. None may exist.
export function checkAliases(body) {
  exactKeys(object(body, 'the alias list'), ['aliases'], ['aliases'], 'the alias list');
  return array(body.aliases, 'aliases').map((alias, index) => {
    exactKeys(object(alias, `aliases[${index}]`), ['alias', 'created', 'protectionBypass', 'redirect', 'uid'], ['alias', 'uid'], `aliases[${index}]`);
    if (alias.protectionBypass !== undefined) {
      const entries = Object.values(object(alias.protectionBypass, `aliases[${index}].protectionBypass`));
      if (entries.length) fail(`alias ${alias.alias} has ${entries.length} access exception (scopes: ${[...new Set(entries.map(entry => isObject(entry) ? String(entry.scope) : type(entry)))].join(', ')}); Shareable Links, access grants and protection exceptions must not exist`);
    }
    if (alias.redirect !== undefined && alias.redirect !== null) fail(`alias ${alias.alias} redirects elsewhere`);
    return string(alias.alias, `aliases[${index}].alias`);
  });
}

// ---- Files: GET /v6/deployments/{id}/files ----------------------------------------------------------------------

// Flattens the documented FileTree into [{path, uid}]. Only "directory" and "file" nodes are allowed: a lambda,
// middleware, symlink or invalid node means the deployment is not the static output that was packaged.
export function flattenFiles(body, {prefix, directories}) {
  if (typeof prefix !== 'string') fail('the file tree prefix of a prebuilt deployment is not pinned yet (EVIDENCE.fileTree)');
  const out = [];
  const seen = new Set();
  const walk = (nodes, base, depth) => {
    if (depth > 32) fail('the deployment file tree is too deep');
    for (const node of array(nodes, 'file tree')) {
      exactKeys(object(node, 'file tree node'), ['children', 'contentType', 'mode', 'name', 'type', 'uid'], ['mode', 'name', 'type'], 'file tree node');
      const name = string(node.name, 'file name');
      if (/[\\/\x00-\x1f\x7f]/.test(name) || name === '.' || name === '..') fail('the deployment file tree has an unsafe name');
      const path = base ? base + '/' + name : name;
      if (seen.has(path)) fail('the deployment file tree has a duplicate path');
      seen.add(path);
      if (node.type === 'directory') {
        directories?.add(path);
        walk(node.children ?? [], path, depth + 1);
      } else if (node.type === 'file') {
        if (node.children != null && array(node.children, 'file children').length) fail('a deployment file has child entries');
        out.push({path, uid: string(node.uid, `uid of ${path}`)});
      }
      else fail(`the deployment holds a ${String(node.type)} at ${path}; only static files are allowed`);
    }
  };
  walk(body, '', 0);
  const strip = prefix.replace(/\/$/, '');
  return out.map(entry => {
    if (strip && !entry.path.startsWith(strip + '/')) fail(`the deployment holds ${entry.path} outside ${strip}/`);
    return {path: strip ? entry.path.slice(strip.length + 1) : entry.path, uid: entry.uid};
  }).sort((a, b) => a.path < b.path ? -1 : 1);
}

// The served file list must equal the local manifest exactly (plus nothing); with uid pinned as SHA-1, every
// file's content too.
export function compareFiles(remote, local, {uidIsSha1}) {
  const want = new Map(local.map(entry => [entry.path, entry]));
  const problems = [];
  for (const entry of remote) {
    const expected = want.get(entry.path);
    if (!expected) problems.push('unexpected file ' + entry.path);
    else if (uidIsSha1 === true && entry.uid !== expected.sha1) problems.push('different content ' + entry.path);
    want.delete(entry.path);
  }
  for (const path of want.keys()) problems.push('missing file ' + path);
  if (problems.length) fail('the deployed files differ from the local manifest:\n' + problems.slice(0, 10).map(text => '  ' + text).join('\n'));
  return {files: remote.length, contentCompared: uidIsSha1 === true};
}

// ---- Deletion: DELETE /v13/deployments/{id} ---------------------------------------------------------------------

export function checkDeleted(body, id) {
  exactKeys(object(body, 'the deletion response'), ['state', 'uid'], ['state', 'uid'], 'the deletion response');
  if (body.state !== 'DELETED' || body.uid !== id) fail('Vercel did not confirm the deletion of this deployment');
  return true;
}

// Shared, strict identity check for the Vercel firewall `projectKey`, used by the runtime firewall checker
// (scripts/web-candidate-vercel-schema.mjs, through preflight in scripts/web-candidate-deploy.mjs) and by the evidence
// sanitizer's local match check (scripts/web-candidate-evidence.mjs). Pure functions: no I/O.
//
// Observed format (maintainer's live diagnostic on BAKA, 2026-12-16, after PR #63): the active firewall configuration's
// projectKey is 39 characters, the exact 32-character projectId, a literal "#" and six alphabetic characters
// (suffixPattern "#AAAAAA"); it does not equal the projectId. Vercel documents the field only as a required string
// (REST API "Read Firewall Configuration", @vercel/sdk 1.28.76 GetFirewallConfig), with no description of the
// composite or of what the suffix means. Because the suffix semantics are not established, the format check below is
// necessary but not sufficient: the runtime check also requires the exact full key pinned by the maintainer in the
// ignored target configuration (.web-candidate/vercel/target.json `firewallProjectKey`), and the evidence match check
// requires the exact full key passed with --expect firewallProjectKey=... . No startsWith, includes or case-folding.
export const FIREWALL_KEY_SEPARATOR = '#';
export const FIREWALL_KEY_SUFFIX = /^[A-Za-z]{6}$/;

// The reason the key is not "<projectId>#<six ASCII letters>" for exactly this projectId, or null when it is.
export function firewallProjectKeyProblem(projectKey, projectId) {
  if (typeof projectId !== 'string' || !projectId) return 'the configured projectId is required to check the firewall projectKey';
  if (projectId.includes(FIREWALL_KEY_SEPARATOR)) return 'the configured projectId contains the "#" separator';
  if (typeof projectKey !== 'string' || !projectKey) return 'the firewall projectKey must be non-empty text';
  const parts = projectKey.split(FIREWALL_KEY_SEPARATOR);
  if (parts.length === 1) return 'the firewall projectKey has no "#" separator after the project id';
  if (parts.length > 2) return 'the firewall projectKey has more than one "#" separator';
  const [id, suffix] = parts;
  if (!id) return 'the firewall projectKey has no project id before the "#" separator';
  if (id !== projectId) return 'the firewall configuration belongs to another project than the configured projectId (the id before "#" differs)';
  if (!suffix) return 'the firewall projectKey has no suffix after the "#" separator';
  if (!FIREWALL_KEY_SUFFIX.test(suffix)) return 'the firewall projectKey suffix is not exactly six ASCII letters';
  return null;
}

// Both the format for this projectId and exact equality with the pinned full key. A missing or malformed pin never
// matches.
export function firewallProjectKeyMatches(projectKey, {projectId, firewallProjectKey}) {
  return firewallProjectKeyProblem(projectKey, projectId) === null && firewallProjectKeyProblem(firewallProjectKey, projectId) === null &&
    projectKey === firewallProjectKey;
}

# Azure candidate A1 local verification

A1 implements local target and approval checks, prebuilt fixture packaging, and a dependency-free static server. The [merged design](AZURE-WEB-CANDIDATE-DESIGN.md) describes the later Azure work. A1 has an empty [Azure approval ledger](../../AZURE-WEB-CANDIDATES.json). The CLI has no upload or resource mutation command, and its content package command refuses after approval verification. The browser test with a same-tenant nonallowlisted identity remains pending.

## Artifacts and trust boundaries

- Use a **separate clean clone** and Node 24. The tool verifies the configured and effective Git origin, the exact commit and frozen installed dependencies. It refuses unexpected ignored files, Vite overrides and state from Vercel or Android. Sentinel generation builds with only PATH and HOME, runs strict provenance and the existing model, source and license checks, and removes temporary `dist/` output. It keeps the verified layout and generates fresh random-byte content, including both model path families. Duplicate files retain their size and duplicate pattern. The wrapper checks nonempty sentinel bytes against the real build hashes.
- The Azure target binds the tenant, subscription, canonical ARM site resource ID and default hostname in a SHA-256 digest. Azure approvals are separate, private, for one exact commit and target digest, valid within a maximum 14-day UTC window, and read from a later reviewed commit on current GitHub `main`. Azure state is local in ignored `.azure-candidate/`. No bearer token, publishing password, actual app setting or browser credential is needed for A1.
- The ZIP32 profile uses sorted stored files with fixed times and modes. Verification checks canonical headers, CRCs, the central directory and EOF, with no extraction. The ZIP contains only `server.mjs`, `manifest.json`, and `static/` files. The local record contains ZIP and manifest SHA-256, exact source and target binding, UTC deadline, byte accounting, and the sentinel nonce and layout when present. `verify` re-derives the complete archive using the checked-out launcher and the fixed placeholder or random-byte fixture. Use a freshly validated build to establish sentinel layout provenance. The ignored record is local evidence and provides no content authorization.
- The server compares the manifest with independently supplied settings, streams hashes over every staged file before listening, rejects extra files and symlinks, and checks the validated file identity when opening a response. It permits exact paths, GET/HEAD and single explicit byte ranges after authorization, with expiry checks and a deadline for active responses. It emits no-store, noindex and other security headers. The attestation contains just the verified manifest SHA-256 and expiry. The approved archive and independent seal remain the trust roots for the launcher. Once verified, the runtime tree must be held immutable against untrusted writers.
- A1 exposes only a synthetic browser-identity fixture on IPv4 loopback. The server requires the fixture hostname and explicit local mode. The fixture header is a public test switch. The default request authorizer grants nobody access and ignores incoming Easy Auth headers. Future Azure server integration requires verifying the provider trust boundary and the expected tenant and user object IDs before plugging in an identity adapter.

## Run on BAKA

Run from the root of a clean checkout of the reviewed A1 commit. The reserved IDs below are synthetic and the hostname is used only as a local HTTP Host header.

```bash
node --version
umask 077
mkdir -p .azure-candidate
cat > .azure-candidate/target.json <<'JSON'
{
  "schema": "atlas-azure-candidate-target/1",
  "tenantId": "00000000-0000-4000-8000-000000000001",
  "subscriptionId": "00000000-0000-4000-8000-000000000003",
  "resourceId": "/subscriptions/00000000-0000-4000-8000-000000000003/resourceGroups/Fixture/providers/Microsoft.Web/sites/atlas-a1-fixture",
  "hostname": "atlas-a1-fixture.azurewebsites.net"
}
JSON
node scripts/test-azure-candidate.mjs
node scripts/azure-candidate.mjs binding
node scripts/azure-candidate.mjs install
EXPIRES_AT=$(node -e 'console.log(new Date(Date.now()+3600000).toISOString().replace(/\.\d{3}Z$/, "Z"))')
node scripts/azure-candidate.mjs placeholder "$EXPIRES_AT"
node scripts/azure-candidate.mjs sentinel "$EXPIRES_AT"
node scripts/azure-candidate.mjs verify placeholder
node scripts/azure-candidate.mjs verify sentinel
python3 -m zipfile -t .azure-candidate/sentinel/candidate.zip
```

The placeholder and sentinel can be verified until their deadline. The optional `fetch` and `verify-approval` commands exercise the independent GitHub main approval gate. The latter refuses with the empty ledger. These commands need no Azure login. Packages belong only in ignored local state.

For a local authenticated and anonymous rehearsal, keep the following server running in one terminal. Extract only an archive that passed `verify`.

```bash
node scripts/azure-candidate.mjs verify placeholder
LOCAL_ROOT=$(mktemp -d)
python3 -m zipfile -e .azure-candidate/placeholder/candidate.zip "$LOCAL_ROOT"
RECORD=.azure-candidate/placeholder/record.json
AZURE_A1_LOCAL_FIXTURE=1 \
AZURE_A1_MANIFEST_SHA256=$(jq -er .manifestSha256 "$RECORD") \
AZURE_A1_TARGET_SHA256=$(jq -er .targetSha256 "$RECORD") \
AZURE_A1_EXPIRES_AT=$(jq -er .expiresAt "$RECORD") \
PORT=4179 node "$LOCAL_ROOT/server.mjs"
```

In a second terminal, expect HTTP 401 from the first request and 200 from the second. Both use the same loopback origin and fixture Host header.

```bash
curl -sS -i -H 'Host: atlas-a1-fixture.azurewebsites.net' http://127.0.0.1:4179/
curl -sS -i -H 'Host: atlas-a1-fixture.azurewebsites.net' \
  -H 'X-Atlas-A1-Fixture: synthetic' http://127.0.0.1:4179/__candidate
```

Stop the loopback server and remove its temporary extraction after the rehearsal. If a crash leaves the ignored A1 lock in place, check that the local packaging process has stopped before removing the empty lock directory. Keep the Azure SCM policy and cloud configuration as they are until a separately approved milestone.

## Regression coverage

The hosted validation workflow runs the offline A1 suite alongside the existing release gates. Tests exercise separate Azure/Vercel/Android ledgers, target identity and date binding, invalid and altered ZIPs, wrong bytes and extra server files, unauthorized and wrong-user requests, path checks, ranges, expiry, and the absence of release or upload commands. Loopback results provide no evidence about the Azure gateway or same-tenant Entra behavior.

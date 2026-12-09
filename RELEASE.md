# Release process

How a Human Atlas build goes from a private test APK to a published release. It applies to the planned **v0.1.0-alpha** (Android, `versionName 0.1.0-alpha`, `versionCode 1`, application ID `com.drriya.bhmsatlas`) and later versions.

**Status (2026-12-09): nothing is released.** No public APK, GitHub Release, store listing or web deployment exists or is authorized. `RELEASE-AUTHORIZATION.json` blocks `web`, `android` and `ios`. The permanent release key has not been generated. Only private debug APKs, built on the maintainer's computer, have been installed, on the maintainer's own phone.

This file is the procedure. The rules it relies on are not changed by it:

- [RELEASE-AUTHORIZATION.md](RELEASE-AUTHORIZATION.md): the two independent gates (strict content provenance and the maintainer's per-target authorization), the list of reviews still pending, and Vercel settings.
- [ANDROID-BUILD.md](ANDROID-BUILD.md): toolchain, phone installation, release signing, key generation, key backup and `apksigner` verification.
- [docs/release/SIGNED-CANDIDATE-PROPOSAL.md](docs/release/SIGNED-CANDIDATE-PROPOSAL.md): the proposed `android-candidate` authorization for private signed-candidate testing. Accepted in principle by the maintainer on 2026-12-08, **not implemented**; a separate task will implement it.

## Stages

| Stage | Signed with | Who may install it | Gates | Status |
| --- | --- | --- | --- | --- |
| 1. Private debug build | Machine debug key | Maintainer's own devices | None (engineering build); `check-auth-artifact.py` and `validate-apk.py` by convention | In use |
| 2. Private signed candidate | Permanent release key | Maintainer's own devices | Provenance, an authorization for that exact commit, signing | Blocked: needs the permanent key and either the candidate mechanism or a scoped `android` authorization |
| 3. Public release | Permanent release key, same bytes as the accepted candidate | Anyone | Everything in RELEASE-AUTHORIZATION.md "Still pending" settled, `android` authorized | Not authorized |

## 1. Private debug builds

Build on a trusted machine (today: the maintainer's computer; the cloud container cannot reach Google's Android SDK host, and CI artifacts on this public repository would be public).

```sh
git clone --branch docs/human-atlas-technical-audit https://github.com/baka-arch/human-atlas.git
cd human-atlas && git checkout <commit>
env | grep '^ATLAS_' && echo 'unset the ATLAS_* settings first'   # pilot auth must stay off
npm ci && npm run check
npm run android:debug
node scripts/validate-native-assets.mjs
node scripts/validate-licenses.mjs --built --native
python scripts/validate-apk.py android/app/build/outputs/apk/debug/app-debug.apk
python scripts/check-auth-artifact.py dist
sha256sum android/app/build/outputs/apk/debug/app-debug.apk
```

Copy the APK out of the build tree under a name with the commit (for example `app-debug-<short sha>.apk`), record path, commit, size and SHA-256 in HANDOFF.md, and install it with `adb install -r` (ANDROID-BUILD.md, "Phone installation"). Never upload a debug APK to CI artifacts, GitHub Releases, chat or file-sharing services.

Device acceptance on each candidate build (record results in ANDROID-VALIDATION.md, separate from browser and emulator evidence): first launch in airplane mode, launcher, themed and splash icons, header greeting, profile creation and switching, anatomy loading and gestures, Day and Night, portrait and landscape, predictive Back, Clinical and Materia Medica, study cards and timed exams, **About → Privacy, Educational use and Licences and notices offline**, export to a chosen folder, background and resume.

## 2. Private signed candidate

A release-signed APK is technically the same as a public one, so building one is treated as a release step.

1. The maintainer generates the permanent key once, outside the repository, and backs it up (ANDROID-BUILD.md, "Generating the permanent key" and "Backup"). Record the certificate's SHA-256 fingerprint; it is public.
2. Authorization for the candidate, chosen by the maintainer:
   - **Until the candidate mechanism exists:** a reviewed maintainer commit sets `android` to `authorized` with a scope such as `"private signed candidate of <full sha>, maintainer devices only"`, and a follow-up commit returns it to `blocked` after the build (option A in the proposal). `test-release-gates.mjs` expectations change in the same commits.
   - **After the proposal is implemented:** an `android-candidate` record pinned to the commit. Not available yet.
3. Build with the signing settings in the environment or the properties file outside Git, never on the command line: `npm run android:release`.
4. Verify before installing (ANDROID-BUILD.md, "Signing and verifying an APK"):

   ```sh
   BT="$ANDROID_HOME/build-tools/36.0.0"
   "$BT/apksigner" verify --verbose --print-certs app-release.apk   # v2 and v3 verified, signer SHA-256 = recorded fingerprint
   "$BT/aapt2" dump badging app-release.apk | head -1                # com.drriya.bhmsatlas, versionCode 1, versionName 0.1.0-alpha
   python scripts/validate-apk.py app-release.apk
   sha256sum app-release.apk
   ```

5. Export progress, uninstall the debug build (signature mismatch), install the candidate and repeat device acceptance. Test an update from one release-signed build to the next with a higher `versionCode`.
6. Keep the candidate APK in access-controlled storage. If acceptance fails, delete it, fix, and repeat from a new commit.

## 3. Checksums

Every APK handed to anyone, including the maintainer, is identified by commit and SHA-256.

- Producer: `sha256sum <file>.apk > <file>.apk.sha256` on the build machine, recorded in HANDOFF.md (private builds) or the release notes (public builds).
- Tester: `sha256sum -c <file>.apk.sha256` on Linux, `shasum -a 256 <file>.apk` on macOS, `Get-FileHash <file>.apk -Algorithm SHA256` in PowerShell. Compare all 64 characters.
- Signature: `apksigner verify --print-certs` must show the published certificate fingerprint. A matching checksum proves the file is the one published; the certificate proves who signed it and that updates will install over it.

Debug builds from different machines have different checksums (debug keys and archive timestamps differ). Release builds are compared by checksum only against the published file, not rebuilt.

## 4. Eventual GitHub publication

Only after the maintainer authorizes the `android` target for a specific commit, in a reviewed commit to RELEASE-AUTHORIZATION.json, with every pending item in RELEASE-AUTHORIZATION.md settled or explicitly waived in writing for the alpha.

1. Publish the **same bytes** that passed signed-candidate acceptance; do not rebuild.
2. Tag the accepted commit on the integration branch: `v0.1.0-alpha` (annotated, by the maintainer). The integration branch is intentionally separate from `main`; merging into `main` is a separate maintainer decision.
3. Create a GitHub Release from that tag, marked **pre-release**, by the maintainer. Attach `human-atlas-0.1.0-alpha.apk` and `human-atlas-0.1.0-alpha.apk.sha256`. In the notes, copy the CHANGELOG.md section, the SHA-256 checksum, the signing certificate SHA-256 fingerprint, the minimum Android version (7.0, API 24), the privacy and educational notices (links to PRIVACY.md and DISCLAIMER.md) and the known limitations.
4. Move the CHANGELOG.md section from "Unreleased" to the version and date in the same or a following commit, and update README.md's install section to point at the release.
5. CI never builds, signs or uploads releases, and holds no signing secrets (ANDROID-BUILD.md). Publication is a manual maintainer step.

Withdrawing a release: mark the GitHub Release as withdrawn or delete its asset, and publish a note. Copies already downloaded keep working; a fix ships as a new version with a higher `versionCode`.

## Checks before any release step

Run from a clean checkout of the exact commit:

```sh
npm ci && npm run check && npm run build
node scripts/validate-provenance.mjs --release
node scripts/test-release-gates.mjs
node scripts/validate-release-authorization.mjs android   # fails until authorized, as intended
node scripts/test-release-signing.mjs
node scripts/validate-licenses.mjs --built
node scripts/test-licence-notices.mjs
```

and confirm all six hosted CI jobs (`validate`, `explorer`, `presentation`, `clinical`, `security`, `android`) are green on that commit.

## What no one other than the maintainer does

Changing RELEASE-AUTHORIZATION.json, generating or handling the permanent key, tagging, creating a GitHub Release, uploading an APK anywhere, deploying the web build, or merging into `main`.

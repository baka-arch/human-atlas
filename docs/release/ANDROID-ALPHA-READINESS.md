# Android v0.1.0-alpha release-readiness audit

**Decision on 2026-12-20: keep public Android release blocked.** The first signed APK passed the maintainer's private smoke test. Its update path, quantitative performance and several release reviews are still open. The shortest path is one versionCode 2 candidate tested as an update from the accepted versionCode 1 and as a clean install, followed by a separate Android-only public decision for those exact bytes.

## Revision comparison and evidence

Compared [signed source `fc4c0e2dbe012e65a427f1cf7a29ec9dcd3b9736`](https://github.com/baka-arch/human-atlas/commit/fc4c0e2dbe012e65a427f1cf7a29ec9dcd3b9736) with the fetched [`origin/main` at `13da9f3dcb89be8de2c85e168b8b7199b66f5239`](https://github.com/baka-arch/human-atlas/commit/13da9f3dcb89be8de2c85e168b8b7199b66f5239). The signed source remains an ancestor.

| Area | Verified repository delta |
|---|---|
| APK inputs and behavior | No changed files in `android/`, `app/`, `web/`, `public/`, `build/` or `sources/`. Package manifests, lockfile, Capacitor and Vite configs, and the native copy, candidate and signing implementations are unchanged. Package ID `com.drriya.bhmsatlas`, version `0.1.0-alpha` (code `1`), min SDK 24 and target/compile SDK 36 are unchanged. Matching sources establish scope, not byte identity for a new build. |
| Android approval and regression contract | PR #58 added the only private approval, for the exact `fc4c0e2` SHA and code 1. `scripts/test-candidate-gate.mjs` and `scripts/test-release-gates.mjs` pin that record. The current main SHA has no private Android approval. All three public targets are still blocked in the unchanged JSON. |
| Acceptance and release documents | PR #59 recorded signed A11 acceptance and the BAKA APK checks in `ANDROID-VALIDATION.md`, plus notes in `CHANGELOG.md` and `HANDOFF.md`. Rights, in-app notices, backup rules and public authorization are unchanged. Some Android status text in `RELEASE.md` and `ANDROID-BUILD.md` predates the signed build. The opening Android validation paragraph still mentions streamed audio. The later signed record, current source and `PRIVACY.md` govern this audit. Correct those Android statements in the later release documentation, along with the proposed code 2. |
| Shared CI and private web work | `validate.yml` gained private-web regression steps and the shared release-gate regression gained cross-channel assertions. `android-development.yml` is unchanged. Other changes are private-web tooling, evidence or guidance, and do not enter the Android package. |

| Evidence class | Results and boundaries |
|---|---|
| Independently verified automation | Candidate source [Validate atlas](https://github.com/baka-arch/human-atlas/actions/runs/48986417813) and [Android development build](https://github.com/baka-arch/human-atlas/actions/runs/48986417630) passed. All six checks on [PR #58](https://github.com/baka-arch/human-atlas/pull/58) passed. The [current main Android build](https://github.com/baka-arch/human-atlas/actions/runs/50601860596) passed. These are engineering builds, gate tests and browser contracts, with no permanent signing key or physical GPU evidence. |
| Maintainer-supplied BAKA verification | The signed file and its record agree in the recorded evidence. Size **37,018,155 bytes**, APK SHA-256 `224ec9c2a13db0e8462fb344f641bff55897af977b7a9f5f30b8ff06e145713b`, certificate SHA-256 `b8d8e1bc9301cdaf40f31cbe2361eac9ff9d8cbfe70e76bc66d92a1c86541890`. BAKA reported one RSA 4096-bit signer, v2/v3 verification, expected badging, a matching record and archive validation (bundled release `009d23522890b61d28f202ee`). This audit reconciled the record against Git and CI. No private APK, raw command log or signing credential was accessed. |
| Maintainer-reported device testing | The iQOO 13 A11 report records 17 pass items on 2026-12-14, including offline use, graphics modes and gestures, profiles, studies, themes, Back, notices, export and resume. Earlier debug `43bfaed` has seven unitemized passes and no measurements. Neither report supplies the OS/WebView build, frame/memory numbers, a signed upgrade, or a confirmed cold first launch in airplane mode. The signed report also leaves themed icon, greeting, exact navigation mode and export provider unspecified. [Evidence and checklist](../../ANDROID-VALIDATION.md#signed-candidates) |

Local audit checks on `13da9f3` passed after the frozen dependency install: TypeScript, `android:sync`, native asset hashes, built/native licence notices, strict provenance, the public release, static signing and private candidate gates, backup rules, licence regression, auth configuration, and the staged web/native credential scan. The current GitHub rules for main require all six check contexts and an up-to-date branch. The audit did not assemble or inspect a signed APK, run Gradle signing tests, or connect to BAKA or a phone.

## Prioritized acceptance checklist

- [ ] **P0 — Recoverable signing key.** The maintainer reported one restore-verified local encrypted backup and a matching encrypted Google Drive copy under a private-only exception. The iQOO copy's checksum is unverified. Make a second encrypted **offline** copy in a different location and verify both independently. On trusted BAKA, restore each into a fresh access-controlled directory, compare checksums privately and run `keytool -list -v -storetype PKCS12 -keystore "$RESTORED_P12"` with the prompt. Match the record's certificate, review expiry and key custody, then remove temporary restored copies. Store passwords separately. No new key or sharing. [Backup policy](../../ANDROID-BUILD.md#backup)
- [ ] **P0 — Produce and accept the upgrade candidate.** Submit a separate minimal version bump to code `2` (or the next unused higher code), keeping `0.1.0-alpha`, the app ID, the permanent certificate and the WebView origin. Update the pinned expectation in `scripts/test-release-signing.mjs`. Once that exact commit is reviewed and on main, the maintainer submits a later approval with the matching code and SHA. When adding an approval, update the coupled expectations in both `test-candidate-gate.mjs` and `test-release-gates.mjs`. Confirm all six checks and use only `npm run android:candidate`. Preserve the old signed bytes for the test and keep both builds private.
- [ ] **P0 — Prove in-place retention and offline setup.** Perform the signed upgrade below, then test the same new APK as a clean install using a spare device or an isolated Android user with no previous Human Atlas data. Enable airplane mode with Wi-Fi off before first launch, exercise the actual anatomy, study and notices, and verify the profile wizard, greeting and themed icon. Retain the old installation's synthetic data; clearing it would invalidate the upgrade evidence.
- [ ] **P0 — Complete release reviews.** Strict provenance passes for all 14 corpora. That verifies documented redistribution rights. Obtain named, dated medical and educator review of anatomy explanations, clinical mappings, pathology, remedy presentation and assessment framing; editorial review of the Allen and Boericke OCR/page ambiguities, repertory and quiz; listening review of generated audio; and design review of the Android presentation. Preserve educational-use, historical-literature and unreviewed-content notices until their actual evidence changes. No signed review record or waiver is inferred from an automated pass, artwork design approval or A11. Record decisions against the exact contents under review. [Provenance](../../CONTENT-PROVENANCE.md#release-decision) · [Pending public requirements](../../RELEASE-AUTHORIZATION.md#still-pending-before-any-public-release)
- [ ] **P0 — Verify privacy and notices in the actual APK.** Check compiled backup exclusions, permissions, packaged licence files and an offline About screen. Verify the pilot is off (clean build without its settings, no account UI or auth traffic), no automatic network traffic attributable to the app during covered flows, export cancel/success to local Documents, and transparent data-removal limitations. The APK still declares INTERNET. OS/WebView network traffic and user-tapped external links are separate. The credential scanner finds privileged material patterns and does not prove pilot auth is off. Preserve upstream MIT, BodyParts3D CC BY 4.0 attribution, Inter OFL, and all bundled web/native notices. OEM cloning and real device transfer remain unverified, so preserve that qualification. [Privacy](../../PRIVACY.md) · [Educational use](../../DISCLAIMER.md) · [Attribution](../../public/ATTRIBUTION.md)
- [ ] **P0 — Clear the name and Meridian mark.** The original artwork has redistribution evidence and recorded visual approval. Record a separate word-mark and design/look-alike search in intended distribution territories, including India and relevant software and educational categories, with terms, date, jurisdictions, hits and disposition. Compare marketplace use as well as registrations. Refer uncertain conflicts for qualified review. [Artwork record](../../CONTENT-PROVENANCE.md#application-artwork-and-repository-screenshot-record) · [WIPO Global Brand Database](https://branddb.wipo.int/)
- [ ] **P1 — Quantify graphics and lifecycle on iQOO 13.** Capture the full code-1 baseline before installing code 2. Repeat the same matrix on code 2 after checking upgrade retention. Block on a reproducible crash, ANR, data loss, broken offline load, persistent black renderer, incorrect deadline, or materially degraded sustained interaction; document residual device limitations. Include an API 24–30 device and a second current WebView if available to cover the legacy backup and compatibility path. Without one, disclose the tested OS/WebView scope and treat API 24 as the declared installation floor, with hardware compatibility outside the tested envelope unverified.
- [ ] **P0 — Authorize only the accepted Android artifact.** Resolve or explicitly disposition remaining public requirements in a reviewed maintainer decision per [RELEASE.md](../../RELEASE.md#4-eventual-github-publication). The signing-backup exception remains private only. Keep web and iOS blocked. The maintainer compares acceptance record, signer, package metadata and SHA-256 before tagging the accepted commit and using the unchanged bytes for the GitHub **pre-release** and checksum. Document the actual versionCode, minimum Android, education/privacy limits and local-data caveats. No rebuild, re-sign or preview upload.

## BAKA and iQOO 13 procedure

Measure the accepted code-1 install first, while it is still on the iQOO 13. Use Bash on BAKA and save evidence outside the checkout in a private directory.

```bash
set -euo pipefail
umask 077
BT="${ANDROID_HOME:?Set ANDROID_HOME to your SDK}/build-tools/36.0.0"
ADB="$ANDROID_HOME/platform-tools/adb"
PKG=com.drriya.bhmsatlas
ACT="$PKG/.MainActivity"
EVIDENCE=$(mktemp -d "$HOME/android-alpha-evidence.XXXXXX")
"$ADB" devices -l
read -r -p 'USB serial of the iQOO 13: ' ANDROID_SERIAL
test -n "$ANDROID_SERIAL"
export ANDROID_SERIAL
```

Follow [Quantitative graphics and native lifecycle](#quantitative-graphics-and-native-lifecycle) with `CODE=1` now, including the graphics matrix, cold launches, memory, thermal and lifecycle checks. Complete and save the baseline before installing code 2. This can be done before approval on the existing code-1 device. Collect it before preparing the upgrade exam draft so measurement runs do not consume that draft's deadline.

### Build and verify after approval

After the maintainer separately approves the code-2 commit, use JDK 21, Node 24, platform 36, build-tools 36.0.0 and platform-tools. Run from a fresh clone at the approved SHA and use the existing protected signing configuration. APK validation uses the signed files and public certificate fingerprint. [Android signing procedure](../../ANDROID-BUILD.md#release-signing)

```bash
read -r -p 'Approved code-2 source SHA: ' NEW_SHA
read -r -p 'Absolute path to the accepted code-1 APK: ' OLD_APK
test "${#NEW_SHA}" -eq 40
git clone https://github.com/baka-arch/human-atlas.git "$EVIDENCE/candidate"
cd "$EVIDENCE/candidate"
git checkout --detach "$NEW_SHA"
test "$(git rev-parse HEAD)" = "$NEW_SHA"
node --version
javac -version
"$ADB" version
node scripts/validate-provenance.mjs --release
npm run android:candidate >"$EVIDENCE/candidate-build.log" 2>&1
NEW_APK="$PWD/android/app/build/outputs/candidate/human-atlas-0.1.0-alpha-${NEW_SHA:0:12}-PRIVATE-CANDIDATE-DO-NOT-DISTRIBUTE.apk"
NEW_RECORD="${NEW_APK%.apk}.record.json"

fingerprint=b8d8e1bc9301cdaf40f31cbe2361eac9ff9d8cbfe70e76bc66d92a1c86541890
old_sha=224ec9c2a13db0e8462fb344f641bff55897af977b7a9f5f30b8ff06e145713b
printf '%s  %s\n' "$old_sha" "$OLD_APK" | sha256sum -c -
(cd "$(dirname "$NEW_APK")" && sha256sum -c "$(basename "$NEW_APK").sha256")
jq -e --arg sha "$NEW_SHA" --arg signer "$fingerprint" --arg pkg "$PKG" \
  --arg hash "$(sha256sum "$NEW_APK" | cut -d ' ' -f 1)" \
  --argjson bytes "$(stat -c %s "$NEW_APK")" \
  '.commit == $sha and .applicationId == $pkg and .versionName == "0.1.0-alpha"
    and .versionCode == 2 and .signerCertificateSha256 == $signer
    and .apk.sha256 == $hash and .apk.bytes == $bytes' "$NEW_RECORD"

for code in 1 2; do
  APK="$OLD_APK"
  if [ "$code" -eq 2 ]; then APK="$NEW_APK"; fi
  "$BT/apksigner" verify --verbose --print-certs "$APK" >"$EVIDENCE/signer-$code.txt"
  grep -Fx 'Verified using v2 scheme (APK Signature Scheme v2): true' "$EVIDENCE/signer-$code.txt"
  grep -Fx 'Verified using v3 scheme (APK Signature Scheme v3): true' "$EVIDENCE/signer-$code.txt"
  grep -Fx 'Number of signers: 1' "$EVIDENCE/signer-$code.txt"
  grep -Fx "Signer #1 certificate SHA-256 digest: $fingerprint" "$EVIDENCE/signer-$code.txt"
  "$BT/aapt2" dump badging "$APK" >"$EVIDENCE/badging-$code.txt"
  grep -F "package: name='$PKG' versionCode='$code' versionName='0.1.0-alpha'" "$EVIDENCE/badging-$code.txt"
  python3 scripts/validate-apk.py "$APK"
  AAPT2="$BT/aapt2" python3 scripts/validate-apk-backup.py "$APK"
  python3 scripts/check-auth-artifact.py "$APK"
done
```

If a higher code than 2 is necessary, substitute that verified code consistently in the commands. Use the candidate checkout when running its scripts and keep the original records with the APKs. Inspect logs privately and publish only redacted summaries.

### Prepare fixtures and upgrade in place

1. Use the maintainer's existing code-1 signed install or a dedicated test installation. Select the phone explicitly using `adb devices -l` and `export ANDROID_SERIAL='<USB serial>'`. Verify installed code below. If absent, install `"$ADB" install "$OLD_APK"` only on the intended test device. If the install is debug, a different signer, or newer, stop and choose a clean test installation elsewhere. No uninstall, downgrade flag, data clear, app clone or work-profile switch on the acceptance device.
2. After saving the code-1 measurements, record two synthetic profiles (one named and one guest), which is active, and distinct bookmarks, card/anatomy and clinical favourites, at least one completed result per profile, and revision state. Set non-default Day/Night, graphics and Labels preferences. Verify each profile sees its own records. Export each profile before updating via **Study → Export progress JSON → local Downloads**, choosing distinct filenames. This is a comparison record: it excludes drafts, settings and other profiles, is unencrypted, and the app has no restore-from-JSON workflow. Preserve source data on-device. Create an unfinished exam with a sufficiently long deadline, note device time, remaining time, answers and flags. Pause it using Back and reopen it once to confirm the draft before the replacement.
3. Confirm the code-1 measurements are complete. With the existing install present and phone offline (airplane mode and Wi-Fi off, USB ADB), use `install -r`. Require success and code 2 afterwards. A rejection is a failed acceptance step. Check the logs and preserve the existing install.

```bash
"$ADB" devices -l
"$ADB" shell dumpsys package "$PKG" | grep -E 'versionCode=|versionName=|firstInstallTime=|lastUpdateTime=' | tee "$EVIDENCE/package-before.txt"
grep -E 'versionCode=1([[:space:]]|$)' "$EVIDENCE/package-before.txt"
"$ADB" install -r "$NEW_APK"
"$ADB" shell dumpsys package "$PKG" | grep -E 'versionCode=|versionName=|firstInstallTime=|lastUpdateTime=' | tee "$EVIDENCE/package-after.txt"
grep -E 'versionCode=2([[:space:]]|$)' "$EVIDENCE/package-after.txt"
"$ADB" shell am start -W -n "$ACT"
```

4. Verify firstInstallTime is unchanged and lastUpdateTime advances. Confirm no new welcome flow, same active profile, all specified preferences/favourites/results/revision, and no cross-profile data. Resume the examination before deadline and check original answers, flags and remaining wall-clock time without resetting the timer. Separately allow a synthetic exam to expire while backgrounded, checking expiry on reopening. Switch profiles, restart, and check again. Re-export each profile using different local names and compare learning JSON before finishing or changing any sessions. For example, with the four files saved in Downloads under the names below:

```bash
for phase in before after; do
  for profile in named guest; do
    file="alpha-$phase-$profile.json"
    "$ADB" pull "/sdcard/Download/$file" "$EVIDENCE/$file"
    jq -S . "$EVIDENCE/$file" >"$EVIDENCE/$file.sorted"
  done
done
for profile in named guest; do
  diff -u "$EVIDENCE/alpha-before-$profile.json.sorted" "$EVIDENCE/alpha-after-$profile.json.sorted"
done
```

On failure, record the exact APK/step, preserve app data, and stop. Plan a reviewed forward fix at a higher code. Installing code 1 over code 2 or reinstalling after deleting app data is not a safe rollback.

### Quantitative graphics and native lifecycle

Record the phone's Android, OEM build, active WebView provider, display dimensions/density, display resolution and refresh setting, navigation mode and thermal conditions. Run code 1 before the upgrade and code 2 after checking retained data. Use the same settings and scripted human gestures for both APKs, with screen recording off while timing. Confirm the code before naming evidence. Capture locally and redact device identifiers and user data before sharing.

```bash
read -r -p 'Installed candidate versionCode (1 or 2): ' CODE
[[ "$CODE" == 1 || "$CODE" == 2 ]]
RUN="$EVIDENCE/code-$CODE"
mkdir -p "$RUN"
{
  "$ADB" shell getprop ro.product.model
  "$ADB" shell getprop ro.build.version.release
  "$ADB" shell getprop ro.build.version.sdk
  "$ADB" shell getprop ro.build.display.id
  "$ADB" shell dumpsys webviewupdate | grep -F 'Current WebView package'
  "$ADB" shell wm size
  "$ADB" shell wm density
  "$ADB" shell settings get global airplane_mode_on
  "$ADB" shell settings get global wifi_on
  "$ADB" shell dumpsys package "$PKG" | grep -E 'versionCode=|versionName='
} >"$RUN/device.txt"
grep -E "versionCode=$CODE([[:space:]]|$)" "$RUN/device.txt"

# Use an idle Explore screen on a synthetic profile, with no uncommitted study input.
for n in 1 2 3; do
  "$ADB" shell am force-stop "$PKG"
  "$ADB" shell am start -W -n "$ACT" | tee "$RUN/cold-$n.txt"
  read -r -p 'When full geometry is ready, record elapsed time separately and press Enter. ' _
done
"$ADB" shell dumpsys meminfo "$PKG" >"$RUN/memory-ready.txt"
```

For each of **Auto, Low, Balanced, Ultra × portrait, landscape**, manually set orientation and quality, wait for the full model, use the same full-body camera view, reset Android frame stats, then orbit steadily for 15 seconds, pinch/pan and resume orbiting. Use three runs per combination and note any thermal throttling or adaptive change. Reopen **About this atlas → Graphics quality → Display details** after the gesture and before another draw-heavy interaction. Record DPR, CSS and buffer dimensions, native fraction, requested and effective quality with reason, median/p95 active draw intervals and sample count, draw calls, triangles, MSAA, framebuffer estimate and GPU. Capture the screenshot after the timed input. Rotate back and forth three times and check buffer dimensions follow the actual canvas. Do a five-minute Balanced/Ultra stress comparison with before/after memory and thermal readings. `am start -W` covers Activity launch. Time full-model readiness separately with a stopwatch. `gfxinfo` counts platform UI frames; WebView/Three.js active draws come from the app's own readout, while `meminfo` PSS is process memory and distinct from estimated framebuffer memory. Compare with the actual refresh budget (16.7 ms at 60 Hz, 8.3 ms at 120 Hz) and baseline variance. Avoid drawing conclusions from cold-cache or thermally mismatched runs.

```bash
# Repeat for each mode, orientation and repetition above.
read -r -p 'Sample label (e.g. auto-portrait-1): ' SAMPLE
[[ "$SAMPLE" =~ ^[a-z0-9-]+$ ]]
"$ADB" shell dumpsys gfxinfo "$PKG" reset >/dev/null
read -r -p 'Run the fixed gestures now, then press Enter. ' _
"$ADB" shell dumpsys gfxinfo "$PKG" framestats >"$RUN/$SAMPLE-frames.txt"
"$ADB" shell dumpsys meminfo "$PKG" >"$RUN/$SAMPLE-memory.txt"
"$ADB" shell dumpsys thermalservice >"$RUN/$SAMPLE-thermal.txt"
read -r -p 'Open the in-app Display details, then press Enter. ' _
"$ADB" exec-out screencap -p >"$RUN/$SAMPLE-display.png"
```

Test both navigation modes through phone settings. ADB KEYCODE_BACK verifies ordinary Back. Use physical edge swipes for predictive preview/cancel/commit at a sheet, the exam pause confirmation and root. Rotate both directions for cutout and bars, use the real keyboard in search/Study, and test simultaneous canvas and sheet gestures plus interruption while loading. Use a unique selected structure and camera composition before each temporary transition. Compare selection, view, clipping and gestures after Home, after lock/unlock and after rotation. After process death, verify the persisted profile/preferences/exam contract, with camera reset acceptable. Repeat a synthetic exam across background/foreground before and beyond its original deadline.

```bash
"$ADB" shell input keyevent KEYCODE_BACK
"$ADB" shell input keyevent KEYCODE_HOME
"$ADB" shell am start -W -n "$ACT"
"$ADB" shell input keyevent KEYCODE_SLEEP
"$ADB" shell input keyevent KEYCODE_WAKEUP
# Unlock on the phone, check state, then simulate eviction while backgrounded.
"$ADB" shell input keyevent KEYCODE_HOME
"$ADB" shell am kill "$PKG"
if "$ADB" shell pidof "$PKG"; then
  printf 'Process still alive. Record eviction as unverified for this run.\n'
else
  "$ADB" shell am start -W -n "$ACT"
fi
"$ADB" shell dumpsys activity exit-info "$PKG" >"$RUN/exit-info.txt"
"$ADB" shell dumpsys meminfo "$PKG" >"$RUN/memory-after-lifecycle.txt"
```

`am kill` only kills processes Android considers safe to kill and does not simulate a low-memory workload. Record process exit or absence before treating it as eviction; real OS pressure and physical WebGL context-loss recovery remain unverified unless observed. Keep WebView debugging disabled on signed builds. Collect device metadata, APK and signer hashes, exact test matrix and results in the signed-candidate record in [ANDROID-VALIDATION.md](../../ANDROID-VALIDATION.md#signed-candidates).

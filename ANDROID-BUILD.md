# Android engineering builds

Use Node 24, a full JDK 21 including javac, Android SDK platform 36, build tools 35.0.0 and 36.0.0, and platform-tools. The project pins Capacitor 8.6.3, Android Gradle Plugin 8.13.0 and Gradle 8.14.3. The wrapper verifies its official distribution checksum. Minimum Android API is 24 and target API is 36.

On Arch Linux or CachyOS install jdk21-openjdk and Android command-line tools through Android Studio or your normal package source. Set JAVA_HOME to /usr/lib/jvm/java-21-openjdk and ANDROID_HOME to an SDK directory you own. Add the SDK's platform-tools and cmdline-tools/latest/bin directories to PATH. Check java -version, javac -version and adb version.

```sh
sdkmanager --licenses
sdkmanager 'platforms;android-36' 'build-tools;35.0.0' 'build-tools;36.0.0' platform-tools
npm ci
npm run check
npm run android:debug
```

The debug command builds the web application, validates the model release, copies and checks the compressed native assets, synchronizes plugins and runs Gradle. The tar 8.0.2 security override remains active. Platform creation and synchronization have been exercised with it.

The output is android/app/build/outputs/apk/debug/app-debug.apk. Check its size and SHA-256 before private distribution. Generated assets, build outputs, local.properties, keys and SDK installations are excluded from Git. Frozen dependencies reproduce the inputs. Debug signing keys and ZIP timestamps can differ between machines.

## Version

The second private alpha candidate uses versionName `0.1.0-alpha` and versionCode `2` (android/app/build.gradle). The accepted private baseline is versionCode `1`. In-place updates need a higher versionCode, the same application ID `com.drriya.bhmsatlas` and the same release key. Capture the [versionCode 1 performance baseline](docs/release/ANDROID-ALPHA-READINESS.md#baka-and-iqoo-13-procedure) on the iQOO 13 before installing code 2. `node scripts/test-release-signing.mjs` fails if the version, application ID or Capacitor appId drift.

## Phone installation

Enable developer options and USB debugging. Connect a data-capable cable, unlock the phone and approve the computer's debugging fingerprint.

```sh
adb devices -l
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n com.drriya.bhmsatlas/.MainActivity
adb logcat
```

Enable airplane mode before the first launch. Anatomy, metadata, study modules and attribution are bundled. If ADB reports unauthorized, unlock and approve the phone. For an empty device list check USB mode, cable and Android udev rules, then restart the ADB server. An update signature mismatch requires the original signing key or an uninstall. Uninstalling removes private progress, so export first. Preserve the signing key and application ID when testing updates.

## Release protection and troubleshooting

npm run build and npm run android:debug are private engineering commands. Public commands build:release, build:vercel and android:release invoke strict content provenance validation and the separate maintainer release authorization (RELEASE-AUTHORIZATION.json, blocked by default; see RELEASE-AUTHORIZATION.md). Gradle tasks containing Release depend on both gates (validateContentProvenance and validateReleaseAuthorization) and on the release signing check (validateReleaseSigning, below). iOS copy hooks check both before copying assets. `npm run android:candidate` builds a private signed candidate of one maintainer-approved commit instead of using the public `android` authorization (RELEASE.md, section 2); the Gradle channel `-PatlasReleaseChannel=candidate` is accepted only on the command line and swaps the public gate for `validateCandidateAuthorization`, keeping provenance and signing. Gradle refuses release tasks when any gate is excluded with `-x`. Since the application artwork and repository screenshot rows were documented on 2026-12-04, no content permission row is unresolved; medical, editorial and design review and physical-device testing remain separate release requirements.

Android CI compiles a debug APK without uploading it as an artifact. Use access-controlled storage for private device testing. Public stores and APK hosting require content clearance and signing review.

Gradle requires a complete JDK. Verify javac and JAVA_HOME when compilation cannot start. The SDK must contain its platforms and build tools with accepted licenses. On restricted machines use writable GRADLE_USER_HOME and ANDROID_USER_HOME directories. Java may need proxy and trusted-CA configuration separately from curl. See ANDROID-VALIDATION.md for actual evidence and hardware checks.

The Vercel configuration also uses build:release, so Vercel builds fail at the release authorization gate until the maintainer authorizes the web target, and vercel.json disables Vercel Git deployments on every branch. Dashboard settings that keep branches without this file from deploying are listed in RELEASE-AUTHORIZATION.md. Engineering validation and Android compilation remain available independently.

On an attached device, run `cd android && ./gradlew :app:connectedDebugAndroidTest` to verify every bundled asset hash through Android AssetManager without networking. The instrumentation APK can be compiled with `./gradlew :app:assembleDebugAndroidTest` even when a device is unavailable.

The verified local development APK was 38,466,993 bytes. Its SHA-256 is recorded in ANDROID-VALIDATION.md. A fresh build can have a different checksum because debug signing and archive timestamps are machine-dependent. Always validate the actual generated archive with `python scripts/validate-apk.py android/app/build/outputs/apk/debug/app-debug.apk`.

## Release signing

Debug builds (`npm run android:debug`, `assembleDebug`) use the machine's debug key and need nothing below. Release tasks are signed only with the release key: android/app/release-signing.gradle reads it from environment variables or a gitignored properties file, never from `-P` Gradle properties, and never prints a password. Every Gradle task whose name contains "release" depends on `validateReleaseSigning`, which runs after the provenance and authorization gates and stops the build with the names (not the values) of any missing setting, so a release build can never fall back to an unsigned or debug-signed archive. It also opens the keystore, checks the alias and key password, refuses a keystore inside the repository checkout or a relative path, and warns when the certificate expires in fewer than 25 years.

Release signing does not authorize a release. While RELEASE-AUTHORIZATION.json blocks `android`, every public release task stops at `validateReleaseAuthorization` before signing is even checked; candidate builds stop at `validateCandidateAuthorization` unless RELEASE-CANDIDATES.json on the integration branch approves the exact commit. See [docs/release/SIGNED-CANDIDATE-PROPOSAL.md](docs/release/SIGNED-CANDIDATE-PROPOSAL.md) for the difference between private signed-candidate testing and public release.

| Setting | Environment variable | Properties key |
| --- | --- | --- |
| Keystore (absolute path or `~/…`, outside the repository) | `ATLAS_RELEASE_STORE_FILE` | `storeFile` |
| Keystore password | `ATLAS_RELEASE_STORE_PASSWORD` | `storePassword` |
| Key alias | `ATLAS_RELEASE_KEY_ALIAS` | `keyAlias` |
| Key password (same as the store password for PKCS12) | `ATLAS_RELEASE_KEY_PASSWORD` | `keyPassword` |

The properties file is read from `ATLAS_RELEASE_SIGNING_PROPERTIES` when set (recommended: outside the checkout, for example `~/.android-keys/human-atlas-signing.properties`), otherwise from `android/release-signing.properties`. Inside the checkout only that one gitignored location is accepted. Environment variables override the file setting by setting. Make the file readable only by you: `chmod 600`.

### What keeps credentials out of Git, logs and CI

- `.gitignore` ignores `*.jks`, `*.keystore`, `*.p12`, `*.pfx`, `*.pepk`, `*.der`, `release-signing.properties`, `keystore.properties` and `signing.properties` anywhere in the tree, and the Gradle check refuses a keystore inside the checkout at all.
- `scripts/test-release-signing.mjs` (validate workflow) checks the ignore rules, that no tracked file is a keystore by name or by JKS/JCEKS magic bytes, that no workflow uploads artifacts or release assets, references signing variables or packages a release, and that the version, application ID and gate wiring are intact. With `--gradle` (Android workflow, and locally) it also runs Gradle against throwaway random PKCS12 keys in a temporary directory outside the repository: missing settings, an absent properties file, wrong store password, unknown alias, keystore inside the checkout and a relative path all fail with a clear message; complete environment and properties-file settings pass; no password appears in the output, even at `--info`; `assembleRelease --dry-run` orders all three gates before packaging and `assembleDebug --dry-run` runs none. The throwaway keys are deleted afterwards and are never the release key.
- The web bundle reads only the three public `ATLAS_*` pilot settings (build/auth-config.ts) and `VITE_ATLAS_URL*`, so signing variables cannot be inlined into dist or the APK.
- `scripts/test-candidate-gate.mjs --gradle` (Android workflow) drives the candidate and public Gradle entry points with fixture approvals in a temporary clone and throwaway keys: missing, wrong, malformed and unauthorized approvals, a dirty tree, changed inputs, pilot settings, wrong or missing signing, excluded gates and a smuggled channel all fail; a candidate approval leaves the public gate blocked; debug builds stay ungated. Nothing is packaged in CI (`--package`, maintainer machine only, also runs the full command once and deletes the result).
- CI holds no release credentials and never builds a release. Do not add signing secrets to GitHub Actions: the repository is public.
- Do not pass passwords on the command line (`-P…`, `-storepass value`), do not use `--scan` or `--debug` for release builds, and do not paste Gradle or keytool output containing environment dumps anywhere public. Enter passwords with `read -rs` so they stay out of shell history.

### Generating the permanent key (maintainer, once, when the release is approved)

The maintainer already used the permanent key for the [accepted private code-1 candidate](ANDROID-VALIDATION.md#signed-candidates). Reuse that key for signed updates. The original key creation procedure uses a trusted machine with JDK 21, outside the repository, with keytool prompting for a password of at least 20 random characters from a password manager.

```sh
install -d -m 700 ~/.android-keys
keytool -genkeypair -v -storetype PKCS12 -keystore ~/.android-keys/human-atlas-release.p12 \
  -alias human-atlas -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=Human Atlas, O=<publisher name>, C=IN"
chmod 600 ~/.android-keys/human-atlas-release.p12
keytool -list -v -storetype PKCS12 -keystore ~/.android-keys/human-atlas-release.p12 -alias human-atlas
```

10000 days is about 27 years; Android keeps accepting an expired certificate for installed apps, but Google Play requires validity past 22 October 2033 and a longer life avoids rotation. Record the SHA-256 certificate fingerprint printed by the last command. The fingerprint is public information and can be written into the release notes; the keystore and password are not.

### Backup

Losing the key means existing installs can never be updated: users would have to uninstall (losing local progress unless exported) and install a differently signed app. Leaking it lets anyone publish updates that Android accepts as genuine.

- Keep at least two encrypted offline copies of the `.p12` in different places (for example an encrypted USB drive and an encrypted archive in a separate location), not in Git, cloud-synced project folders, chat or email.
- Store the password separately from the keystore, in a password manager, with the alias and the SHA-256 fingerprint.
- Test a restore once: copy a backup to a fresh directory and run `keytool -list -v` on it; the fingerprint must match.
- If the app later moves to Google Play, use Play App Signing and upload this same key (Play Console's encrypted export, a `.pepk` file, which is also gitignored) so that Play builds update sideloaded installs. Decide this before the first public release.

### Signing and verifying an APK

When the `android` target is authorized, with the credentials in the environment or properties file (for a private candidate use `npm run android:candidate` instead, RELEASE.md section 2; it writes `android/app/build/outputs/candidate/human-atlas-<version>-<sha12>-PRIVATE-CANDIDATE-DO-NOT-DISTRIBUTE.apk` with its `.sha256` and `.record.json` and runs the `apksigner` check itself):

```sh
read -rs ATLAS_RELEASE_STORE_PASSWORD; export ATLAS_RELEASE_STORE_PASSWORD
export ATLAS_RELEASE_KEY_PASSWORD="$ATLAS_RELEASE_STORE_PASSWORD"
export ATLAS_RELEASE_STORE_FILE=~/.android-keys/human-atlas-release.p12 ATLAS_RELEASE_KEY_ALIAS=human-atlas
npm run android:release          # provenance, authorization and signing gates, then assembleRelease
```

Output: android/app/build/outputs/apk/release/app-release.apk. Verify it before anything else, with build tools 36.0.0:

```sh
BT="$ANDROID_HOME/build-tools/36.0.0"
"$BT/apksigner" verify --verbose --print-certs android/app/build/outputs/apk/release/app-release.apk
"$BT/aapt2" dump badging android/app/build/outputs/apk/release/app-release.apk | head -1
python scripts/validate-apk.py android/app/build/outputs/apk/release/app-release.apk
sha256sum android/app/build/outputs/apk/release/app-release.apk
```

`apksigner` must report v2 and v3 schemes verified and a signer SHA-256 digest equal to the recorded fingerprint; `aapt2` must show `package: name='com.drriya.bhmsatlas' versionCode='2' versionName='0.1.0-alpha'`. To sign an existing unsigned archive by hand instead, align first and keep passwords in the environment: `zipalign -P 16 -f 4 in.apk aligned.apk` then `apksigner sign --ks ~/.android-keys/human-atlas-release.p12 --ks-key-alias human-atlas --ks-pass env:ATLAS_RELEASE_STORE_PASSWORD --key-pass env:ATLAS_RELEASE_KEY_PASSWORD --out signed.apk aligned.apk`.

A phone with a debug build installed must uninstall it before installing a release-signed build (signature mismatch); export progress first. After that, release-signed updates install over each other as long as the key and application ID stay the same and the versionCode increases.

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

npm run build and npm run android:debug are private engineering commands. Public commands build:release, build:vercel and android:release invoke strict content provenance validation and the separate maintainer release authorization (RELEASE-AUTHORIZATION.json, blocked by default; see RELEASE-AUTHORIZATION.md). Gradle tasks containing Release depend on both gates (validateContentProvenance and validateReleaseAuthorization). iOS copy hooks check both before copying assets. Since the application artwork and repository screenshot rows were documented on 2026-12-04, no content permission row is unresolved; medical, editorial and design review and physical-device testing remain separate release requirements.

Android CI compiles a debug APK without uploading it as an artifact. Use access-controlled storage for private device testing. Public stores and APK hosting require content clearance and signing review.

Gradle requires a complete JDK. Verify javac and JAVA_HOME when compilation cannot start. The SDK must contain its platforms and build tools with accepted licenses. On restricted machines use writable GRADLE_USER_HOME and ANDROID_USER_HOME directories. Java may need proxy and trusted-CA configuration separately from curl. See ANDROID-VALIDATION.md for actual evidence and hardware checks.

The Vercel configuration also uses build:release, so Vercel builds fail at the release authorization gate until the maintainer authorizes the web target, and vercel.json disables Vercel Git deployments on every branch. Dashboard settings that keep branches without this file from deploying are listed in RELEASE-AUTHORIZATION.md. Engineering validation and Android compilation remain available independently.

On an attached device, run `cd android && ./gradlew :app:connectedDebugAndroidTest` to verify every bundled asset hash through Android AssetManager without networking. The instrumentation APK can be compiled with `./gradlew :app:assembleDebugAndroidTest` even when a device is unavailable.

The verified local development APK was 38,466,993 bytes. Its SHA-256 is recorded in ANDROID-VALIDATION.md. A fresh build can have a different checksum because debug signing and archive timestamps are machine-dependent. Always validate the actual generated archive with `python scripts/validate-apk.py android/app/build/outputs/apk/debug/app-debug.apk`.

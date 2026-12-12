# Human Atlas

An interactive 3D anatomy explorer built with React, Three.js, and shadcn/ui. Take the BodyParts3D adult male reference apart into **2,234 individually selectable meshes**, explore **15 anatomical systems**, and search **3,432 named concepts**.

![Human Atlas desktop viewer showing the assembled BodyParts3D model, system toggles and study tools](docs/screenshots/human-atlas-desktop.png)

*Screenshot of this application's production build. Anatomy rendered from BodyParts3D, © The Database Center for Life Science, CC BY 4.0. Interface icons from Lucide (ISC). See [content provenance](CONTENT-PROVENANCE.md).*

## Explore

- Orbit, zoom, and select structures directly on the body.
- Toggle individual systems or use skeleton and organ presets.
- Move from assembled anatomy to a spaced inventory of every visible piece.
- Search anatomical names and source identifiers.
- Isolate a selected structure and read its details.
- Use compact controls and detail panels on mobile.
- Create a named or guest local profile; keep favorites, study history and exam drafts separate on this device. Edit or switch profiles from the study tools menu. See [local profiles](LOCAL-PROFILES.md) for migration and storage behavior.

## Run locally

Requires Node.js 22.13 or newer. No API keys or accounts are needed.

```sh
npm ci
npm run dev
```

Open http://localhost:3016. To build the static site, run `npm run build`; the output is in `dist/`.

## Validate

```sh
npm run check
node scripts/validate-atlas.mjs
node scripts/validate-interactions.mjs
npm run build
```

Validation covers mesh buffers, names and concept membership, nonoverlapping exploded layouts at desktop and mobile aspect ratios, search and inspection contracts, and tap-versus-drag handling. Browser interaction checks have exercised selection, system controls, search, isolation, rotation, and 390×844, 320×568, and 844×390 layouts. Phone controls stay clear of the exploded inventory, and isolated structures fit the space above or beside the detail panel. Physical-device performance and real multitouch hardware have not been tested.

## Anatomy data

The current viewer uses **BodyParts3D 4.0**, an adult male reference anatomy, licensed **CC BY 4.0**. It does not represent every human structure or variation. Individual source meshes are distinct from named concepts, which may group multiple meshes. Descriptions distinguish general system context from individual organ explanations.

Geometry is simplified for browser performance while retaining every source mesh. The packaged model contains 2,288,268 triangles and downloads approximately 33 MB of compressed geometry. Full credits, source links, and adaptation details are in [ATTRIBUTION.md](public/ATTRIBUTION.md).

This is an educational explorer, not a diagnostic or surgical tool. See [educational use and content notices](DISCLAIMER.md).

## How it works

Geometry is merged into batches. Per-structure GPU textures control translation, visibility, and selection, while component geometry supports accurate picking. Exploded layouts pack only the visible pieces. Rendering updates when the scene changes; orbit controls remain responsive without thousands of separate draw calls.

The optional WebMCP tools expose anatomy search and inspection in compatible browsers. The visible interface works without them.

## Rebuilding geometry

The repository includes browser-ready geometry. Rebuilding it is optional: obtain the official BodyParts3D OBJ archive and English metadata tables, prepare the joined concepts and display-system mappings, run `scripts/convert-anatomy.py`, then `node scripts/optimize-anatomy.mjs` and `node scripts/compress-models.mjs`. Simplification uses a 0.2% relative error limit per structure.

## Deploy

There is no public web deployment, and none is authorized. `vercel.json` turns off Vercel's automatic Git deployments, and its build command, `npm run build:release`, stops unless strict content provenance passes and the maintainer has authorized the `web` target. `npm run build` produces `dist/` for local and private testing only. See [RELEASE-AUTHORIZATION.md](RELEASE-AUTHORIZATION.md).

## License

Original application code is released under the [MIT License](LICENSE). **The anatomy data has its own CC BY 4.0 license**; preserve the attribution when redistributing it. Third-party dependencies retain their respective licenses; their notices ship in [public/THIRD-PARTY-NOTICES.txt](public/THIRD-PARTY-NOTICES.txt) and open from About in the app. This project derives from [ashemag/human-atlas](https://github.com/ashemag/human-atlas).

Issues and pull requests are welcome; open pull requests against `main`. Please include reproduction steps and browser/device details for interaction problems.

## Android

### Release status

The first Android alpha, **0.1.0-alpha**, is in preparation ([changelog](CHANGELOG.md)). **Public APK distribution is not yet authorized**: there is no public download, GitHub Release or store listing, and none should be shared. Private test builds are installed only on the maintainer's own devices. Publication waits for the maintainer's authorization and the pending reviews listed in [RELEASE-AUTHORIZATION.md](RELEASE-AUTHORIZATION.md). The full procedure (private candidates, signing, checksum verification and eventual GitHub publication) is in [RELEASE.md](RELEASE.md).

### Installing (once a release is published)

These steps are prepared for the alpha and do not apply until a release exists.

1. Use a phone with Android 7.0 or later. The APK is about 38 MB.
2. Download `human-atlas-0.1.0-alpha.apk` and its `.sha256` file only from this repository's GitHub Releases page.
3. Check the file before installing: `sha256sum -c human-atlas-0.1.0-alpha.apk.sha256` (Linux), `shasum -a 256 human-atlas-0.1.0-alpha.apk` (macOS) or `Get-FileHash human-atlas-0.1.0-alpha.apk -Algorithm SHA256` (Windows), and compare all 64 characters with the release notes.
4. Open the APK on the phone. Android asks you to allow installs from the app you used to open it (for example your browser or file manager); allow it for this install, then turn it off again.
5. Launch Human Atlas. It works offline from the first launch.

If you used a private test build before, export your progress (Study → Export progress JSON) and uninstall it first; a test build and the release are signed with different keys. Uninstalling removes all local data.

### Development builds

Human Atlas includes a Capacitor Android project using the same web viewer. Use `npm ci` and `npm run android:debug` with JDK 21 and Android SDK 36. See [ANDROID-BUILD.md](ANDROID-BUILD.md) for Linux and phone setup and [ANDROID-VALIDATION.md](ANDROID-VALIDATION.md) for native behavior and verification. Development APKs are for private testing only and must never be uploaded publicly. Public distribution requires `npm run build:release` or `npm run android:release`, strict content provenance and the maintainer's release authorization.

## Privacy

Profiles, learning records and settings stay on your device. Human Atlas has no accounts, analytics, advertising or tracking, and makes no network requests of its own in the alpha build. Android cloud backup is off and app data is excluded from device-to-device transfer. You can export your progress, and uninstalling removes everything. Details, including the disabled pilot sign-in and planned account features, are in [PRIVACY.md](PRIVACY.md). The same summary is in the app under About.

## Documentation

| Topic | Document |
| --- | --- |
| Privacy | [PRIVACY.md](PRIVACY.md) |
| Educational use and content notices | [DISCLAIMER.md](DISCLAIMER.md) |
| Licences and attribution | [LICENSE](LICENSE), [public/ATTRIBUTION.md](public/ATTRIBUTION.md), [public/THIRD-PARTY-NOTICES.txt](public/THIRD-PARTY-NOTICES.txt), [CONTENT-PROVENANCE.md](CONTENT-PROVENANCE.md) |
| Releases | [RELEASE.md](RELEASE.md), [RELEASE-AUTHORIZATION.md](RELEASE-AUTHORIZATION.md), [CHANGELOG.md](CHANGELOG.md) |
| Android | [ANDROID-BUILD.md](ANDROID-BUILD.md), [ANDROID-VALIDATION.md](ANDROID-VALIDATION.md) |
| Local profiles | [LOCAL-PROFILES.md](LOCAL-PROFILES.md) |

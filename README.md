# ArkFramework

ArkFramework is a Windows x64 plugin host for Unity IL2CPP applications. It runs a local browser workbench, manages native plugins and exposes a versioned C API for sharing services.

The public build includes the host, core, SDK and test fixtures. You can build and test it without a game installation. Local battle execution and analytics require separately distributed components.

> Third-party tools may violate a game's terms of service. Use only in an environment where you have permission.

## Build and run

Open an x64 Visual Studio developer shell with MSVC, the Windows SDK, CMake 3.22+, Ninja, Node.js 22.12+ and npm. Run these commands from the repository root.

```powershell
cmake --preset daily
cmake --build --preset daily
.\build\msvc-daily\release\ArkFramework.exe --check
.\build\msvc-daily\release\ArkFramework.exe
```

Open **System** to check the installation and connection status. Closing the browser leaves the host in the Windows tray. Choose **Quit workbench** to stop it.

Use `ArkFramework.exe --restart` after a local deployment to hand off the workbench in the same installation directory. This preserves the broker session. Reload updated game plugins separately while idle.

## Connect and run a trial

Choose **Authorize connection** in System or the tray and approve the Windows prompt. Once monitoring starts, launch the game normally and sign in. If the broker is waiting for a new launch, restart the game. Keep the window restored.

Local trials require the optional operation components. For connection issues, see [troubleshooting](docs/architecture.md#connection-troubleshooting).

1. In **Operation**, open **Stage → Select** to browse the Terminal. The stage code switches operations within the current chapter.
2. Check the selected formation in **Squad**. For custom squads, double-click an operator to add or remove them and drag to reorder. Edits save to the selected squad. Preset formations allow inspection only.
3. Review enemy routes on the map and spawn timing in **Intelligence** below the panels. Route previews are estimates.
4. Choose **Start** and deploy manually in the game. Follow statistics in **Live**. After the battle ends, check **History** before retrying.

## Local files

The optional `ArkWorkspace.dll` sits beside the executable. The runtime directory contains the core, plugins, configuration, logs, catalog and cache. Preserve the squad database (`workspace.db`), trial records (`trial-history/*.json`) and exports (`exports/*.csv`) when moving installations. See [migration](#public-release).

## Development

See [runtime architecture](docs/architecture.md) for process boundaries and protocols, or the [plugin SDK](docs/plugin-sdk.md) to build a plugin.

### Developer CLI

From the repository root, run `node ark` for help. The CLI uses Node built-ins and discovers the x64 MSVC environment through Visual Studio Installer. A regular Windows terminal works. The original CMake presets remain available directly.

```powershell
node ark doctor
node ark build daily
node ark test web
node ark test
node ark deploy --dry-run
node ark deploy
node ark check
node ark restart
node ark verify --stage 0-1
```

- `doctor` checks for Node, MSVC, CMake, CTest and Ninja. Use `doctor --paths` to see their full paths.
- `build` configures and builds the selected preset. `test` also runs its tests. Both default to `browser`. The `integration` preset builds the sibling ArkOperation checkout first.
- `deploy` requires an existing local installation. It runs the browser preset and tests, verifies a staged executable by SHA-256 and runs its runtime file check. The dry run stops before replacement. Only the checkout's `ArkFramework.exe` is updated. A locked previous image may require removal after exit.
- `check` verifies installed runtime files. `restart` requests a workbench restart separately.
- `verify` checks the latest local battle record. Use `--watch 120` to wait for a new result or `--csv FILE` to specify an export.

### Choose a preset

| Preset | Purpose | Output |
| --- | --- | --- |
| daily | Install a runnable workbench without test targets | build/msvc-daily/release |
| core | Build native libraries and fixtures without Node.js | build/core |
| web | Iterate on the web host and resource tests | build/msvc-web |
| browser | Test the public distribution | build/msvc-browser |
| integration | Test with sibling components and local data | build/msvc-integration |

```powershell
cmake --preset browser
cmake --build --preset browser
ctest --preset browser --output-on-failure
```

Replace `browser` with `core` for the native suite. Check the registered tests with `ctest --preset browser -N` before comparing results across machines.

### Optional integration

The [integration preset](CMakePresets.json) expects sibling ArkOperation and ArkAnalytics checkouts, a local `runtime/data/resource-index.tsv` and the sibling file `ArknightsGameData/zh_CN/gamedata/excel/stage_table.json`. Browser tests need Playwright available to Node and Chromium. Set `ARK_CHROMIUM` to override the browser executable.

```powershell
cmake -S ../ArkOperation --preset release
cmake --build ../ArkOperation/out/msvc -j 4
ctest --test-dir ../ArkOperation/out/msvc --output-on-failure
cmake --preset integration
cmake --build --preset integration
ctest --preset integration --output-on-failure
```

For custom layouts, set `ARK_TEST_COMPANION` to the provider DLL, `ARK_NATIVE_TEST_BUILD` to the configured operation build and `ARK_ANALYTICS_SOURCE` to the analytics source directory. Use `cmake --build --preset integration --target regression` for the focused suite. Mock sessions cannot verify Windows consent or live gameplay.

### Verify a record

Run one of these commands from the source root with Node.js. The watcher waits for a new record. Neither command starts a battle.

```powershell
node --experimental-strip-types tools/audit/verify-battle.mjs --latest --stage 0-1
node --experimental-strip-types tools/audit/verify-battle.mjs --watch 180 --stage 0-1
```

Use `--csv <path>` to compare an analytics export. A consistent record can still describe a defeat.

### Rebuild optional data

Use local game data and inspect staged output before replacing a working catalog. Keep generated files out of source control.

```powershell
npm ci --prefix tools/catalog --ignore-scripts
node tools/catalog/build_catalog.mjs --output build/catalog-next
node tools/catalog/audit_catalog.mjs --previews build/catalog-next/data/previews-v1 --index build/catalog-next/data/resource-index.tsv
node tools/catalog/build_offline_catalog.mjs --data ../ArknightsGameData/zh_CN/gamedata --output build/offline-data
```

Only full catalog and language generation require the optional `opencc-js` dependency installed above. To refresh localized names with the sibling language data available, run

```powershell
node tools/catalog/build_languages.mjs ../ArknightsGameData-i18n runtime/data/i18n
```

Use `node tools/resources/cache_icons.mjs` with `class DEST`, `branch TABLE DEST` or `module TABLE DEST` to refresh the corresponding icon cache. Use `node tools/catalog/index_waves.mjs GAMEDATA OUTPUT` for a standalone spawn index.

## Public release

Choose an unused destination. The packaging script builds the browser distribution, runs tests and writes a checksum manifest and archive.

```powershell
cmake -P cmake/package.cmake
cmake "-Doutput=package/ArkFramework-browser" -P cmake/verify-release.cmake
```

The verifier checks the inventory and hashes against the existing manifest. Keep private DLLs, local indexes, session data and records out of public packages. To migrate user data, stop both installations and use a separate destination.

```powershell
cmake "-Dsource=runtime" "-Dtarget=package/ArkFramework-browser/runtime" -P cmake/migrate-runtime.cmake
```

Keep the source until you verify the destination. Resolve conflicting user files individually.

## License and credits

Framework modifications are licensed under [GPL-3.0-or-later](LICENSE). Plugins are licensed separately. Retain the third-party notices distributed with the application, including MinHook, Vue and cpp-httplib. [REFramework](https://github.com/praydog/REFramework) inspired the plugin lifecycle and frame callbacks.

# ArkFramework

A native plugin framework for Windows x64 Unity IL2CPP games with a browser workbench.

- **Core** `ArkFramework.dll` manages plugin loading, unloading, hot reload and shared services.
- **Launcher** `ArkFramework.exe` opens the local workbench in your browser.
- **Optional Analytics plugin** `plugins/ArkAnalytics.dll` collects damage events and produces operator statistics.

> For study and research. Third-party tools may violate a game's terms of service. Use at your own risk.

## Browser workbench 8.9

Open `ArkFramework.exe` to browse stages, filter operators and prepare squads. See the [workbench guide](docs/browser.md) for the differences between the public and companion builds.

Closing the tab leaves ArkFramework in the Windows tray. The companion checks the current Windows session for the game without launching it or asking for elevation. Hover over the icon for connection status or click it to reopen the workbench. Choose **Authorize connection** in the header or tray. The tooltip and System page show whether to start or restart the game. Approve the Windows prompt before starting or restarting the game manually. Use **Quit workbench** in System or the tray to exit. System is the main management interface for connection status, errors, diagnostics, cancellation, plugin controls and settings. Node.js and npm are build dependencies only.

The workbench shares connections across tabs where supported and caches stage details. Companion builds store squad slots in Windows SQLite. Tabs navigate independently and detect conflicting draft saves. Battle commands pause while minimized and the last damage snapshot stays visible until the window returns. See [architecture](docs/architecture.md) and [migration](docs/browser.md#migration). The release includes an initial `SHA256SUMS` manifest.

## Plugins

When upgrading, stop the game and workbench and remove previous plugin DLLs before installing ArkOperation.dll and ArkAnalytics.dll. Both the host and core must use the same status protocol.

Use System to load, reload or unload supported plugins. A plugin can delay unloading while it is busy.

Logs, cache and exports live in `logs`, `cache` and `exports` under the runtime root.

## Repository

```text
include/ark/            Plugin SDK headers
src/core/               Plugin manager, native hooks and D3D11 frame dispatch
src/app/                ArkFramework application entry point
src/web/                Local service and Vue workbench
src/resources/          Resource catalog and portrait decoding
src/broker/             Headless connection broker and startup checks
src/bootstrap/          Window message bootstrap
plugins/common/         Shared IL2CPP runtime helpers
../ArkAnalytics/        Optional telemetry and CSV export (separate checkout)
../ArkOperation/        Optional local provider and plugin (separate checkout)
tests/                  Unit, lifecycle and native hook tests
third_party/            cpp-httplib、MinHook 1.3.4
cmake/                  Build, test and packaging rules
docs/plugin-sdk.md      Plugin development guide
```

## Build

Use an x64 Developer Command Prompt for Visual Studio 2022 or Build Tools 2026 with MSVC, Windows SDK, CMake 3.22+ and Ninja. The browser build also requires Node.js 22.12+ and npm. Index generation and release checks use Python 3.9+.

For daily use, build and stage the single-EXE installation without Python, Playwright or test fixtures.

```sh
cmake --preset daily
cmake --build --preset daily
```

The daily preset installs into `build/msvc-daily/release`. It leaves the running workspace and its data untouched. Use the browser preset for tests and verified releases.

Build the core and SDK fixtures without installing Node.js:

```sh
cmake --preset core
cmake --build --preset core
ctest --preset core
```

### Local integration tests

The optional integration preset uses sibling ArkOperation and ArkAnalytics checkouts. The public browser and release presets remain independent of that checkout. Use a matching Playwright installation resolvable by Node, Chromium (or set `ARK_CHROMIUM` to its executable), a prepared `runtime/data/resource-index.tsv` and a sibling `ArknightsGameData/zh_CN/gamedata/excel/stage_table.json`.

Run from the repository root. The browser fixtures use disposable workspaces and a mock service.

```sh
cmake -S ../ArkOperation --preset release
cmake --build ../ArkOperation/out/msvc -j 4
ctest --test-dir ../ArkOperation/out/msvc --output-on-failure
cmake --preset integration
cmake --build --preset integration
ctest --preset integration
```

Override `ARK_TEST_COMPANION` and `ARK_BROWSER_TEST_DATA` at configure time for non-default output locations. Use a separate build directory for public packaging.

### Headless regression

After configuring both builds, run `cmake --build --preset integration --target regression` in the developer shell. Set `ARK_NATIVE_TEST_BUILD` at configure time for a nonstandard local battle build. The target refreshes the isolated test host and runs the selected CTest suites. The regression target runs without Python. Configure with `-DCMAKE_DISABLE_FIND_PACKAGE_Python3=TRUE` to verify this. Additional checks including `workspace_pair` and `squad_contract` require Python 3.9+. The isolated host obtains its own temporary session, sends start and end requests to a mock battle service and checks the live response. No browser, installed game session or saved squad is required.

The read-only verifier uses Node.js and the workbench metrics module. It requires no Python or npm packages.

```sh
node --experimental-strip-types tools/verify-battle.mjs --latest --stage 0-1
node --experimental-strip-types tools/verify-battle.mjs --watch 180 --stage 0-1
```

Start the watcher before starting a battle in the workbench. It excludes existing records and CSVs from automatic matching and exits after checking the next saved run or reaching the timeout in seconds. Both modes check the history file against the meter CSV and per-second operator data. Stage filtering is optional. Automatic matching requires the same battle counter, matching statistics and a CSV modification time within two minutes of the record. If several exports match, supply the exact file with `--csv PATH`. These checks establish data consistency, not victory or correct on-screen rendering. They never start a live game or change runtime data.

For a minimal native build, use a separate directory so the test presets keep their defaults.

```sh
cmake --preset core -B build/core-min -DBUILD_TESTING=OFF
cmake --build build/core-min -j 4
```

This builds the core, bootstrap and damage meter without the resource library, test host, Node.js or Python. For release verification use the normal test-enabled presets.

Version 8.9 uses plugin ABI 2. Upgrade the core and all native plugins as a set after stopping the previous runtime. Old plugin binaries cannot use the new callback layout. Keep the previous installation for rollback.

### Package a release

Run from the repository root.

```sh
cmake -P cmake/package.cmake
```

The script builds, runs CTest, installs into `package/ArkFramework-browser`, verifies the single EXE layout and runs `--check`. [Generate indexes separately](docs/browser.md#standalone-build) under `runtime/data`.

It also produces `ArkFramework-browser.zip` and `ArkFramework-browser.zip.sha256`. The archive contains the manifest, listed files and empty runtime directories. The script reads it back to verify each SHA-256.

Existing directories, archives and checksums block replacement. Choose a new path with `cmake "-Doutput=package/ArkFramework-browser-8.9.0-r2" -P cmake/package.cmake`.

### Development

```sh
cmake --preset browser
cmake --build --preset browser
ctest --preset browser
```

Find outputs in `build/msvc-browser/dist`. The [web preset](docs/browser.md#standalone-build) builds the browser host and a subset of tests.

To include Analytics, configure with `cmake --preset browser -DARK_ANALYTICS_SOURCE:PATH=../ArkAnalytics` before building. Leave the path empty for a framework-only build. Back up installed DLLs before updating. Builds do not deploy or back up plugins.

## Usage

Keep this release layout together when moving the installation.

```text
ArkFramework.exe
runtime\ArkFramework.dll
runtime\ArkBootstrap.dll
runtime\plugins\
runtime\data\
runtime\config\
runtime\logs\
runtime\cache\
LICENSE
licenses\
```

Open **ArkFramework.exe**. Later launches reuse the existing service.

### Migration

Close the old workbench and game. Start with a clean distribution. Run the following from the source tree with your two installation paths.

```sh
cmake -Dsource=old/runtime -Dtarget=new/runtime -P cmake/migrate-runtime.cmake
```

Migration preserves originals and verifies SHA-256 per file. Squads stay in `workspace.db`. Settings and the Web draft go into `config`. Existing destination indexes in `data` take precedence. Logs, CSVs and trials go into `logs`, `exports` and `trial-history`. A conflicting user file stops migration without undoing previous copies. Old plugins, caches and pending commands stay behind.

### Optional game connection

Native menus and diagnostic messages always use English. The language selector changes the Web interface and game data only.

Open **System** for setup instructions and missing file checks. Choose **Authorize connection** in the workbench header or tray. Administrator approval allows the broker to load local battle plugins on the next game launch. Restart an already running game after approval. This is an explicit local action: the host asks Windows for permission with its fixed elevated headless broker mode (`--broker`), and you review the UAC prompt. The browser cannot supply an executable, arguments or elevation; the Web service, SQLite access and configuration stay unprivileged. See [privileged broker responsibilities](docs/broker-privileges.md).

Accept the Windows permission prompt if appropriate and launch the game through Hypergryph Launcher. While waiting for the game or its next launch, choose **Stop waiting for game** in System to keep the workbench open. A workbench-managed session has no console window or error dialog: System shows status, errors and host-observed session transitions. Quitting the workbench cancels a managed session it started. Closing a browser tab or updating in place does not cancel that session. The game stays open.

Releases use `runtime` for plugins, logs and settings. Development builds use the output directory directly.

### Developer diagnostics

`ArkFramework.exe --check` checks startup files without elevation. Open **System** to check missing files, session ownership, errors and logs or export a diagnostic report.

## Tests

`ctest --preset browser` includes the following checks.

- With Analytics enabled, `analytics_tests` covers event history, statistics and stage name indexing.
- `lifecycle_tests` checks real DLLs, dependencies, services and shutdown.
- `native_hook_tests` checks shared chains, enable and disable operations and cross-thread teardown.

`build\msvc-browser\dist\ArkFrameworkHost.exe` is a standalone D3D11 host. Its self-test uses replay data to check frame dispatch and clean exit.

```powershell
.\build\msvc-browser\dist\ArkFrameworkHost.exe --self-test
```

Run `.\build\msvc-browser\dist\ArkFrameworkHost.exe --close-test` for the shutdown regression. The host sends `WM_CLOSE` after the first dispatched frame. Exit code zero means the window callback could wait for the framework thread without blocking cleanup.

## Plugin development

See the [plugin SDK](docs/plugin-sdk.md) for the standalone headers and the `Ark::PluginSDK` CMake target.

## Third-party components

- [MinHook](https://github.com/TsudaKageyu/minhook) v1.3.4 — BSD 2-Clause。

See the component directories and release `licenses` for full terms. [REFramework](https://github.com/praydog/REFramework) inspired the plugin lifecycle and frame callbacks.

## License

- Framework modifications are subject to [GPL v3.0 or later](LICENSE).
- Plugins are licensed separately.
- Third-party components retain their MIT or BSD 2-Clause licenses.

# ArkFramework

A native plugin framework for Windows x64 Unity IL2CPP games with a browser workbench.

- **Core** `ArkFramework.dll` manages plugin loading, unloading, hot reload and shared services.
- **Launcher** `ArkFramework.exe` opens the local workbench in your browser.
- **Damage meter** `plugins/damage_meter.dll` collects damage events and produces operator statistics.

> For study and research. Third-party tools may violate a game's terms of service. Use at your own risk.

## Browser workbench 8.9

Open `ArkFramework.exe` to browse stages, filter operators and prepare squads. See the [workbench guide](docs/browser.md) for the differences between the public and companion builds.

Closing the tab leaves ArkFramework in the Windows tray. The companion checks the current Windows session for the game without launching it or asking for elevation. Hover over the icon for connection status or click it to reopen the workbench. System is the single management interface for connection status, errors, diagnostics, cancellation, plugin controls and settings. Node.js and npm are build dependencies only.

The workbench shares connections across tabs where supported and caches stage details. Companion builds store squad slots in Windows SQLite. Tabs navigate independently and detect conflicting draft saves. Battle commands pause while minimized and the last damage snapshot stays visible until the window returns. See [architecture](docs/architecture.md) and [migration](docs/browser.md#migration). The release includes an initial `SHA256SUMS` manifest.

## Plugins

Use System to load, reload or unload supported plugins. A plugin can delay unloading while it is busy.

Logs, cache and exports live in `logs`, `cache` and `exports` under the runtime root.

## Repository

```text
include/ark/            Plugin SDK headers
src/core/               Plugin manager, native hooks and D3D11 frame dispatch
src/app/                ArkFramework application entry point
src/web/                Local service and Vue workbench
src/resources/          Resource catalog and portrait decoding
src/loader/             Shared startup logic and diagnostic loader
src/bootstrap/          Window message bootstrap
plugins/common/         Shared IL2CPP runtime helpers
plugins/damage_meter/   Damage statistics
tests/                  Unit, lifecycle and native hook tests
third_party/            cpp-httplib、MinHook 1.3.4
cmake/                  Build, test and packaging rules
docs/plugin-sdk.md      Plugin development guide
```

## Build

Use an x64 Developer Command Prompt for Visual Studio 2022 or Build Tools 2026 with MSVC, Windows SDK, CMake 3.22+ and Ninja. The browser build also requires Node.js 22.12+ and npm. Index generation and release checks use Python 3.9+.

For daily use, build and stage the single-EXE installation without Python, Playwright, test fixtures or the standalone diagnostic executable.

```sh
cmake --preset daily
cmake --build --preset daily
```

The daily preset installs into `build/msvc-daily/release`. It leaves the running workspace and its data untouched. Use the browser preset for tests and verified releases.

Build the core, SDK fixtures and bundled plugin without installing Node.js:

```sh
cmake --preset core
cmake --build --preset core
ctest --preset core
```

### Local integration tests

The optional integration preset uses an independent local provider checkout at `plugins/local_battle`. The public browser and release presets remain independent of that checkout. Use Python 3.9+, a matching Playwright installation resolvable by Node, Chromium (or set `ARK_CHROMIUM` to its executable), a prepared `runtime/data/resource-index.tsv` and a sibling `ArknightsGameData/zh_CN/gamedata/excel/stage_table.json`.

Run from the repository root. The browser fixtures use disposable workspaces and a mock service.

```sh
cmake -S plugins/local_battle --preset release
cmake --build plugins/local_battle/out/msvc -j 4
ctest --test-dir plugins/local_battle/out/msvc --output-on-failure
cmake --preset integration
cmake --build --preset integration
ctest --preset integration
```

Override `ARK_TEST_COMPANION` and `ARK_BROWSER_TEST_DATA` at configure time for non-default output locations. Use a separate build directory for public packaging.

For a minimal native build, use a separate directory so the test presets keep their defaults.

```sh
cmake --preset core -B build/core-min -DBUILD_TESTING=OFF
cmake --build build/core-min -j 4
```

This builds the core, bootstrap, diagnostic loader and damage meter without the resource library, test host, Node.js or Python. All Web builds leave the standalone diagnostic loader as an explicit target. The daily EXE links the same loader library. For release verification use the normal test-enabled presets.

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

After a full build, run `cmake --build --preset browser --target damage_meter` for just the meter. Back up installed DLLs before updating. Builds do not deploy or back up plugins.

## Usage

Keep this release layout together when moving the installation.

```text
ArkFramework.exe
runtime\ArkFramework.dll
runtime\ArkBootstrap.dll
runtime\plugins\damage_meter.dll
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

Open **System → Enable game connection** for setup instructions and missing file checks. Choose **Enable game connection** in System to start the managed session. This is an explicit local action: the host asks Windows for permission with its fixed elevated headless broker mode (`--broker`), and you review the UAC prompt. The browser cannot supply an executable, arguments or elevation; the Web service, SQLite access and configuration stay unprivileged. See [privileged broker responsibilities](docs/loader-privileges.md).

Accept the Windows permission prompt if appropriate and launch the game through Hypergryph Launcher. While waiting for the game or its next launch, choose **Stop waiting for game** in System to keep the workbench open. A workbench-managed session has no console window or error dialog: System shows status, errors and host-observed session transitions. Quitting the workbench cancels a managed session it started. Closing a browser tab or updating in place does not cancel that session. The standalone developer diagnostic `ArkFramework.exe --loader` keeps its own console; close that window to stop it. Independently started diagnostics and the game stay open.

Releases use `runtime` for plugins, logs and settings. Development builds use the output directory directly.

### Developer diagnostics

`ArkFramework.exe --check` checks startup files without elevation. Build the optional diagnostic executable with `cmake --build --preset browser --target ArkFrameworkLoader`.

```text
ArkFrameworkLoader.exe --watch [--method remote-thread|window-hook] [--timeout-seconds N] [--report file.json]
ArkFrameworkLoader.exe --pid <PID> [...]          # Diagnose an existing process
ArkFrameworkLoader.exe --pid <PID> --diagnose     # Report integrity levels only
ArkFrameworkLoader.exe --self-test [--method ...] # Exercise startup in the test host
```

Add `--report <path>` to the developer loader command for JSON output.

## Tests

`ctest --preset browser` includes the following checks.

- `damage_meter_tests` covers event history, statistics and stage name indexing.
- `lifecycle_tests` checks real DLLs, dependencies, services and shutdown.
- `native_hook_tests` checks shared chains, enable and disable operations and cross-thread teardown.

`build\msvc-browser\dist\ArkFrameworkHost.exe` is a standalone D3D11 host. These three methods use replay data to check frame dispatch and clean exit.

```powershell
.\build\msvc-browser\dist\ArkFrameworkHost.exe --self-test
.\build\msvc-browser\dist\ArkFrameworkLoader.exe --self-test --method remote-thread --timeout-seconds 30
.\build\msvc-browser\dist\ArkFrameworkLoader.exe --self-test --method window-hook --timeout-seconds 30
.\build\msvc-browser\dist\ArkFrameworkLoader.exe --watch --self-test --timeout-seconds 30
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

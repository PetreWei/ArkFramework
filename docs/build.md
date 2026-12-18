# Build, test and package

Use the [README prerequisites](../README.md#build-and-run). Run each command from the ArkFramework root unless stated otherwise. Each preset has its own build directory.

## Choose a preset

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

Replace `browser` with `core` for the native suite. Python 3.9+ enables additional checks and is required for the packaging scripts. Check the registered tests with `ctest --preset browser -N` before comparing results across machines.

## Optional integration

The [integration preset](../CMakePresets.json) expects sibling ArkOperation and ArkAnalytics checkouts, a local `runtime/data/resource-index.tsv` and the sibling file `ArknightsGameData/zh_CN/gamedata/excel/stage_table.json`. Browser tests need Playwright available to Node and Chromium. Set `ARK_CHROMIUM` to override the browser executable.

```powershell
cmake -S ../ArkOperation --preset release
cmake --build ../ArkOperation/out/msvc -j 4
ctest --test-dir ../ArkOperation/out/msvc --output-on-failure
cmake --preset integration
cmake --build --preset integration
ctest --preset integration --output-on-failure
```

For custom layouts, set `ARK_TEST_COMPANION` to the provider DLL, `ARK_NATIVE_TEST_BUILD` to the configured operation build and `ARK_ANALYTICS_SOURCE` to the analytics source directory. Use `cmake --build --preset integration --target regression` for the focused suite. Mock sessions cannot verify Windows consent or live gameplay.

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

# Plugin SDK

Plugins are DLLs under the core's `plugins\` directory. Use the C ABI in `include/ark/plugin.h`.

```cpp
ARK_EXPORT const ArkPluginInfoV1* ark_plugin_query();
ARK_EXPORT bool ark_plugin_initialize(const ArkPluginApiV2* api);
ARK_EXPORT bool ark_plugin_shutdown();
// Optional side-effect-free preflight. Returning false keeps the entire chain running.
ARK_EXPORT bool ark_plugin_can_unload(char* reason, size_t capacity);
```

`ArkPluginInfoV1` declares the struct size, `ARK_ABI_VERSION`, `ARK_FRAME_VERSION`, name, version, author, flags and direct dependency filenames. ABI or frame version mismatches prevent loading.

## Standalone SDK

The generic plugin contract consists of `ark/plugin.h` and `ark/frame_version.h`. Use the standalone CMake project to stage those headers and the license without configuring the runtime, browser or test host.

```sh
cmake -S sdk -B build/sdk -G Ninja
cmake --install build/sdk --prefix build/sdk-prefix
```

Configure a consumer with `-DCMAKE_PREFIX_PATH=<absolute-path-to-sdk-prefix>` and use the header-only target in its CMake project.

```cmake
find_package(ArkPluginSDK CONFIG REQUIRED)
target_link_libraries(my_plugin PRIVATE Ark::PluginSDK)
```

The target supplies the include directory. The consumer owns its compiler and Windows definitions. Battle, damage, resource and workspace contracts are application-specific and remain in the source repository. The SDK does not require their headers or link the framework. The host and plugin must agree on the ABI and frame version. ABI 1 plugins require migration to ABI 2.

## Minimal example

```cpp
#include <ark/plugin.h>
#include <ark/frame_version.h>

namespace {
const ArkPluginApiV2* host = nullptr;

void frame(void*, const ArkFrameV1*) {}
} // namespace

ARK_EXPORT const ArkPluginInfoV1* ark_plugin_query() {
    static const ArkPluginInfoV1 info{sizeof(ArkPluginInfoV1), ARK_ABI_VERSION, ARK_FRAME_VERSION,
                                      "Hello", "1.0.0", "Example"};
    return &info;
}

ARK_EXPORT bool ark_plugin_initialize(const ArkPluginApiV2* api) {
    if (!api || api->size < sizeof(ArkPluginApiV2) || api->abi_version != ARK_ABI_VERSION ||
        api->frame_version != ARK_FRAME_VERSION) {
        return false;
    }
    host = api;
    return host->on_frame(host->owner, frame, nullptr) != 0;
}

ARK_EXPORT bool ark_plugin_shutdown() {
    host = nullptr;
    return true;
}
```

## Core responsibilities

The core manages dependencies, lifecycle, named services, frame callbacks, queued game tasks and shared native hooks. The browser host owns the UI.

## Dependencies and services

- Declare at most 256 leaf filenames inside the plugin directory. Providers initialize before consumers. Missing dependencies, cycles and paths outside that directory are rejected.
- Register an in-process function table with `provide_service(owner, name, abi, table, table_size)`. Consumers call `require_service(owner, name, abi, minimum_size)` and check the version, size and required functions.
- Only direct dependencies grant service access. Providers outlive their consumers.
- Pass plain data, buffers with explicit lengths and function pointers across DLLs. Keep STL containers and private ownership inside the originating module.

An in-process host can call `ark_framework_with_service(name, abi, minimum_size, callback, user)`. The provider lease lasts only for the callback. Never retain the table or pointers. False indicates an unavailable service, shutdown or a callback exception.

## Lifecycle

- Each callback belongs to a plugin instance. Unload blocks new entries, removes callbacks and pending tasks, then waits for active work.
- Only successful cleanup permits `FreeLibrary` and shadow copy removal. Timeout or a false `ark_plugin_shutdown` retains the module and dependencies. SDK callbacks are already removed during shutdown, so a second removal may return false.
- Unload refuses providers with active consumers. Reload preflights the transitive chain, stops consumers first and restarts providers first.
- Keep `ark_plugin_can_unload` free of side effects and return a bounded, null-terminated reason on refusal. Recheck mutable conditions during shutdown.
- Reserve `ARK_PLUGIN_PROCESS_LIFETIME` for modules that must stay resident until process exit.
- Reload creates a new instance without transferring private state. Stop and join private threads and detach external callbacks during shutdown.

## Frames and the game thread

- `on_frame` runs on the render thread. Frame version is 0 and `reserved_context` is null. ABI 2 removes the two legacy UI callbacks. Rebuild every plugin with the new headers. ABI 1 binaries are rejected before initialization.

- Schedule main-thread work with `queue_game_task`. The core owns the queue. The plugin adapter calls `pump_game_tasks` on the appropriate thread.

## Shared native callbacks

`create_native_hook`, `enable_native_hook` and `remove_native_hook` manage shared targets.

- Windows x64 only. Up to four integer or pointer register arguments and an integer, pointer or void result. Stack arguments and floating-point or vector values are unsupported. Targets must remain resident.
- A new registration starts disabled. Its owner controls its ID. Enabled callbacks run newest first and `original` continues the chain to the single underlying call.
- Disabling skips that callback without waiting for active calls. The last disable restores the entry point.
- Removal waits for active calls. Timeout, self-removal or a circular wait returns false and retains state for a retry.
- Stop asynchronous sources, remove callbacks, then destroy private state.

## Battle event service

Declare `ArkAnalytics.dll` as a dependency to request `ark.battle.events` and `ArkBattleEventsApiV1` from `include/ark/battle.h`.

- `read(after, buffer, capacity, status)` returns up to 4096 events after the given sequence. Start at zero and retain the last sequence to avoid double counting.
- Events include `BattleStart`, `Damage`, `Elemental`, `BattleEnd` and `Clock`. A partial history indicates a late connection or truncation. An overrun means the reader fell behind the 65,536-event buffer.
- `frame(out)` exposes the logic frame and battle ID to the render thread. Check the ID. False means unavailable. The final frame persists until the next start.
- Damage types are physical (1), arts (2), true (3), healing (4) and elemental (5). Only `ARK_DAMAGE` type 5 counts as elemental HP loss. Exclude `ARK_ELEMENTAL` buildup, healing and unknown types.
- `game_time` uses `BattleController.fixedPlayTime` even when joining late.

The meter keeps collecting across browser navigation. Unload and reload discard its in-memory history.

Only the standalone `ArkFrameworkHost.exe` exposes `ark.battle.test`.

## Shared helpers

Plugins can compile these helpers from `plugins/common` as needed.

- `il2cpp_exports.h` resolves runtime exports and checks executable addresses.
- `il2cpp_runtime.*` supports reflection and managed calls on attached threads.

## Headless resource queries

C++20 tools can link the `ark_resources` static library from `src/resources` through CMake.

```cpp
#include "resource_catalog.h"

ark::resources::ResourceCatalog catalog;
if (catalog.load(root)) {
    const auto *api = catalog.service();
    ArkResourceEntryV1 entry{};
    if (api->character_at(api->context, 0, &entry)) {
        // The caller owns this copy.
    }
}
```

Finish loading before publishing to readers. Service pointers expire with their catalog. On replacement, keep the previous object alive until its readers finish.

### Check reload in isolation

Run `lifecycle_tests.exe --reload-check <absolute-path-to-trusted-plugin>` in a test build. It uses a separate `reload-check-<PID>` directory.

The test queues five reloads, checks replacement of each module copy and verifies shutdown. The Web control test exercises the production management channel.

Use System to explicitly reload a recognized plugin after replacing its DLL.

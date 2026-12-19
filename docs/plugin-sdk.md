# Native plugin SDK

Build a Windows x64 DLL against [plugin.h](../sdk/include/ark/plugin.h). The core requires ABI 2 and [frame version 0](../sdk/include/ark/frame_version.h). Rebuild older plugins after migrating their API calls.

## Use the SDK from a checkout

For a source build, add the SDK once and link its interface target. Replace the first path with the SDK directory in your checkout.

```cmake
add_subdirectory(path/to/ArkFramework/sdk ark-sdk)
target_link_libraries(my_plugin PRIVATE Ark::PluginSDK)
```

## Install the headers

From the framework root in an x64 MSVC developer shell, run

```powershell
cmake -S sdk -B build/sdk -G Ninja
cmake --install build/sdk --prefix build/sdk-prefix
```

Set the consumer's `CMAKE_PREFIX_PATH` to the absolute installation prefix. After declaring the DLL target, add

```cmake
find_package(ArkPluginSDK CONFIG REQUIRED)
target_link_libraries(my_plugin PRIVATE Ark::PluginSDK)
```

The target supplies include paths. The consumer selects its compiler settings. Application contracts such as battle statistics and the workspace protocol remain in the framework source tree.

## Exports

```cpp
#include <ark/plugin.h>
ARK_EXPORT const ArkPluginInfoV1* ark_plugin_query();
ARK_EXPORT bool ark_plugin_initialize(const ArkPluginApiV2* api);
ARK_EXPORT bool ark_plugin_shutdown();

// Optional, side-effect-free readiness check
ARK_EXPORT bool ark_plugin_can_unload(char* reason, size_t capacity);
```

Return stable metadata from query. Validate API versions before registering callbacks. Track resources acquired during initialization so partial failure can release them. Keep exceptions inside the DLL.

Use services only while their lease is valid. For an in-process host, `ark_framework_with_service` holds a lease for the callback duration. Copy required values before returning and discard borrowed pointers.

## Management

Place trusted DLLs in the core's `plugins` directory. Use ASCII filenames for additional plugins. Disk discovery alone does not assign a live ID to an extra plugin. Refresh inventory after a core restart and address actions using the current process and slot.

Before unloading, report any busy state through the optional readiness check. The core removes registered callbacks and drains active work. Shutdown must stop plugin-owned workers and release resources. A timeout or failed shutdown keeps the module and dependencies resident. Restart the session if safe cleanup cannot be established.

To exercise lifecycle handling in isolation, run `lifecycle_tests.exe --reload-check <absolute-path-to-trusted-plugin>` from a test build. The fixture uses a process-specific directory. Verify initialization, cleanup and a second load before testing in a live session.

// Standalone Windows x64 ABI checks. No framework or platform headers required.
#include <ark/plugin.h>
#include <ark/frame_version.h>
#include <type_traits>

#if __has_include(<ark/workspace.h>) || __has_include(<ark/battle.h>) || __has_include("plugin_manager.h")
#error The generic SDK must not export application or core headers.
#endif

static_assert(ARK_ABI_VERSION == 2 && ARK_FRAME_VERSION == 0);
static_assert(sizeof(void*) == 8);
static_assert(std::is_standard_layout_v<ArkFrameV1> && sizeof(ArkFrameV1) == 24);
static_assert(offsetof(ArkFrameV1, delta_time) == 16);
static_assert(std::is_standard_layout_v<ArkPluginInfoV1> && sizeof(ArkPluginInfoV1) == 64);
static_assert(offsetof(ArkPluginInfoV1, flags) == 40);
static_assert(offsetof(ArkPluginInfoV1, dependencies) == 48);
static_assert(std::is_standard_layout_v<ArkPluginApiV2> && sizeof(ArkPluginApiV2) == 112);
static_assert(offsetof(ArkPluginApiV2, owner) == 16);
static_assert(offsetof(ArkPluginApiV2, log) == 32);
static_assert(offsetof(ArkPluginApiV2, provide_service) == 72);
static_assert(offsetof(ArkPluginApiV2, require_service) == 80);
static_assert(sizeof(ArkBootOptionsV1) == 16);

int main() {
    return ArkFrameV1{}.size == sizeof(ArkFrameV1) && ArkBootOptionsV1{}.size == sizeof(ArkBootOptionsV1) ? 0 : 1;
}

#include <ark/plugin.h>
#include <ark/workspace.h>
#include <imgui.h>

#include "overlay_layout.h"

namespace {
ark::workspace::WorkspaceLayout layout;
const ArkPluginApiV1* api = nullptr;
void begin() {
    layout.begin();
    if (api) {
        api->log(api->owner, 1, "Workspace layout active");
        api = nullptr;
    }
}
const ArkWorkspaceV1 service{begin, [] { layout.end(); }};
} // namespace

ARK_EXPORT const ArkPluginInfoV1* ark_plugin_query() {
    static const ArkPluginInfoV1 info{sizeof(ArkPluginInfoV1), ARK_ABI_VERSION, IMGUI_VERSION_NUM,
                                      "工作台布局", "1.0.0", "ArkFramework"};
    return &info;
}

ARK_EXPORT bool ark_plugin_initialize(const ArkPluginApiV1* host) {
    if (!host || !host->log || !host->provide_service) {
        return false;
    }
    api = host;
    return host->provide_service(host->owner, kWorkspaceService, kWorkspaceAbi, &service,
                                 sizeof(service));
}

ARK_EXPORT bool ark_plugin_shutdown() {
    return true;
}

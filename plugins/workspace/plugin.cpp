#include <ark/plugin.h>
#include <ark/workspace.h>
#include <imgui.h>

#include "overlay_layout.h"
#include "resource_browser.h"
#include "resource_catalog.h"

namespace {
ark::workspace::WorkspaceLayout layout;
ark::resources::ResourceCatalog resources;
ark::workspace::ResourceBrowser browser;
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
    static const ArkPluginInfoV1 info{
        sizeof(ArkPluginInfoV1), ARK_ABI_VERSION, IMGUI_VERSION_NUM, "工作台布局", "1.5.0",
        "ArkFramework"};
    return &info;
}

ARK_EXPORT bool ark_plugin_initialize(const ArkPluginApiV1* host) {
    if (!host || !host->log || !host->provide_service) {
        return false;
    }
    api = host;
    layout.set_tools([] { browser.draw(*resources.service()); });
    if (host->root_directory) {
        try {
            auto root =
                std::filesystem::path(reinterpret_cast<const char8_t*>(host->root_directory));
            if (resources.load(root)) {
                const auto* s = resources.service();
                layout.set_status(std::to_string(s->stage_count) + " 关卡   " +
                                  std::to_string(s->character_count) + " 干员");
                host->log(host->owner, 1, "Local resource index loaded");
            }
            if (layout.load_waves(root / "waves.tsv")) {
                host->log(host->owner, 1, "Local wave index loaded");
            }
        } catch (...) {
            host->log(host->owner, 2, "Unable to read optional wave index");
        }
    }
    if (!host->provide_service(host->owner, kResourceService, kResourceAbi, resources.service(),
                               sizeof(ArkResourcesV1))) return false;
    return host->provide_service(host->owner, kWorkspaceService, kWorkspaceAbi, &service,
                                 sizeof(service));
}

ARK_EXPORT bool ark_plugin_shutdown() {
    return true;
}

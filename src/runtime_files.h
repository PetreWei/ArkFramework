#pragma once

#include "runtime_status.h"
#include <vector>

namespace ark::runtime {
// The core links ArkImGui even with the browser UI. Only the desktop layout
// plugin is optional. Installed plugins still participate in normal discovery.
struct RuntimeFiles {
    bool browser;
    std::vector<std::string> missing;
};

inline RuntimeFiles inspect_files(const std::filesystem::path& root) {
    RuntimeFiles result{web_mode(root), {}};
    auto require = [&](const char* relative) {
        std::error_code error;
        if (!std::filesystem::is_regular_file(root / relative, error))
            result.missing.emplace_back(relative);
    };
    require("ArkFramework.dll");
    require("ArkBootstrap.dll");
    require("ArkImGui.dll");
    if (!result.browser) require("plugins/workspace.dll");
    return result;
}
} // namespace ark::runtime

#pragma once

#include "runtime_status.h"
#include <vector>

namespace ark::runtime {
// A desktop-capable core links ImGui even when its windows are hidden.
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
    if (!browser_build) require("ArkImGui.dll");
    if (!result.browser) require("plugins/workspace.dll");
    return result;
}
} // namespace ark::runtime

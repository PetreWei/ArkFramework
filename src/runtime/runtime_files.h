#pragma once

#include "runtime_status.h"
#include <vector>

namespace ark::runtime {
struct RuntimeFiles {
    std::vector<std::string> missing;
};

inline RuntimeFiles inspect_files(const std::filesystem::path& root) {
    RuntimeFiles result;
    auto require = [&](const char* relative) {
        std::error_code error;
        if (!std::filesystem::is_regular_file(root / relative, error))
            result.missing.emplace_back(relative);
    };
    require("ArkFramework.dll");
    require("ArkBootstrap.dll");
    return result;
}
} // namespace ark::runtime

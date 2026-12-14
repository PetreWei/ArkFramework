#pragma once
#include <filesystem>
#include <memory>
#include <string>

namespace ark::web {
// Optional, statically linked provider. The catalog has already resolved id.
struct StageProvider {
    virtual ~StageProvider() = default;
    virtual std::string battle(const std::string&, const std::string&) { return {}; }
    virtual std::string detail(const std::string& id) = 0;
};

std::unique_ptr<StageProvider> loadProvider(const std::filesystem::path& root);
} // namespace ark::web

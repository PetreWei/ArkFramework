#pragma once
#include <filesystem>
#include <memory>
#include <string>

namespace ark::web {
// Optional, statically linked provider. The catalog has already resolved id.
inline constexpr unsigned workspace_version = 2;
bool game_minimized(const std::filesystem::path& root);
struct StageProvider {
    virtual unsigned version() const noexcept = 0;
    virtual ~StageProvider() = default;
    virtual std::string battle(const std::string&, const std::string&) { return {}; }
    virtual std::string detail(const std::string& id) = 0;
};

std::unique_ptr<StageProvider> loadProvider(const std::filesystem::path& root);
} // namespace ark::web

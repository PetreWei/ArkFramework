#pragma once
#include <filesystem>
#include <memory>
#include <string>

namespace ark::web {
// Optional, statically linked provider. The catalog has already resolved id.
inline constexpr unsigned workspace_version = 5;
bool game_minimized(const std::filesystem::path& root);
struct StageProvider {
    virtual unsigned version() const noexcept = 0;
    virtual ~StageProvider() = default;
    virtual std::string metadata() = 0;
    virtual std::string slots() = 0;
    virtual std::string saveSquad(const std::string& body) = 0;
    virtual std::string training() = 0;
    virtual std::string history(unsigned offset, const std::string& stage) = 0;
    virtual std::string status() = 0;
    virtual std::string edit(const std::string& body) = 0;
    virtual std::string detail(const std::string& id) = 0;
};

std::unique_ptr<StageProvider> loadProvider(const std::filesystem::path& root);
} // namespace ark::web

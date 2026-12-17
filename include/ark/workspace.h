#pragma once
#include <filesystem>
#include <memory>
#include <string>

namespace ark::web {
// C++ facade local to the host. Only the plain function table crosses the DLL boundary.
inline constexpr unsigned workspace_version = 6;
// Wire IDs are stable. ID 3 was the retired aggregate training query.
enum class Query : unsigned { Metadata = 0, Slots = 1, Save = 2, History = 4, Status = 5, Edit = 6, Detail = 7 };
using Sink = bool (*)(void*, const char*, size_t) noexcept;
struct ProviderApi {
    unsigned size, version;
    void* context;
    void (*destroy)(void*) noexcept;
    bool (*invoke)(void*, Query, const char*, size_t, unsigned, void*, Sink) noexcept;
};
// On a matching version with unavailable data, return false and set only version.
using OpenProvider = bool (*)(unsigned, const wchar_t*, ProviderApi*) noexcept;
struct StageProvider {
    virtual unsigned version() const noexcept = 0;
    virtual ~StageProvider() = default;
    virtual std::string metadata() = 0;
    virtual std::string slots() = 0;
    virtual std::string saveSquad(const std::string& body) = 0;
    virtual std::string history(unsigned offset, const std::string& stage) = 0;
    virtual std::string status() = 0;
    virtual std::string edit(const std::string& body) = 0;
    virtual std::string detail(const std::string& id) = 0;
};

std::unique_ptr<StageProvider> loadProvider(const std::filesystem::path& root);
} // namespace ark::web

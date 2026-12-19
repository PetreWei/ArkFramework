#pragma once
#include "provider_api.h"
#include <filesystem>
#include <memory>
#include <string>

namespace ark::web {
// C++ facade local to the host. Only the plain function table crosses the DLL boundary.
inline constexpr unsigned operation_protocol_version = 6;
// Wire IDs are stable. ID 3 was the retired aggregate training query.
enum class Query : unsigned { Metadata = 0, Slots = 1, Save = 2, History = 4, Status = 5, Edit = 6, Detail = 7 };
using ProviderApiV1 = ProviderTableV1<Query>;
// On a matching version with unavailable data, return false and set only version.
using OpenProvider = bool (*)(unsigned, const wchar_t*, ProviderApiV1*) noexcept;
struct OperationProvider {
    virtual unsigned version() const noexcept = 0;
    virtual ~OperationProvider() = default;
    virtual std::string metadata() = 0;
    virtual std::string slots() = 0;
    virtual std::string saveSquad(const std::string& body) = 0;
    virtual std::string history(unsigned offset, const std::string& stage) = 0;
    virtual std::string status() = 0;
    virtual std::string streamStatus(const std::string&) { return status(); }
    virtual std::string edit(const std::string& body) = 0;
    virtual std::string detail(const std::string& id) = 0;
};

std::unique_ptr<OperationProvider> loadProvider(const std::filesystem::path& root);
} // namespace ark::web

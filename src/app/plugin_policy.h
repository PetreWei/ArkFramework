#pragma once
#include "../runtime/runtime_status.h"
#include <array>
#include <string_view>

namespace ark::app {
// Reserve stable IDs for built-ins. Additional IDs last for the core session.
struct ManagedPlugin { const char* key; const char* file; };
inline constexpr ManagedPlugin registry[] = {
    {"", ""}, // retired
    {"ark.operation", "ArkOperation.dll"},
    {"ark.analytics", "ArkAnalytics.dll"},
};
static_assert(std::size(registry) < runtime::page_size);
inline bool manageable(std::string_view file) {
    return file.size() > 4 && file.size() < 256 &&
        file.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._- ") == std::string_view::npos &&
        !_stricmp(std::string(file.substr(file.size()-4)).c_str(), ".dll");
}
inline constexpr std::wstring_view retired_plugin = L"workspace.dll";
} // namespace ark::app

#pragma once
#include "../runtime_status.h"
#include <array>
#include <string_view>

namespace ark::app {
// Management IDs are part of Status8. Discovery accepts other SDK plugins too.
struct ManagedPlugin { const char* key; const char* file; };
inline constexpr ManagedPlugin registry[] = {
    {"", ""}, // retired
    {"ark.operation", "local_battle.dll"},
    {"ark.analytics", "damage_meter.dll"},
};
static_assert(std::size(registry) == runtime::slot_count);
inline constexpr std::wstring_view retired_plugin = L"workspace.dll";
} // namespace ark::app

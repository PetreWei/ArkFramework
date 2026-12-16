#pragma once
#include "../runtime_status.h"
#include <array>
#include <string_view>

namespace ark::app {
// Management IDs are part of Status8. Discovery accepts other SDK plugins too.
inline constexpr std::array plugin_names{"", "local_battle.dll", "damage_meter.dll"};
static_assert(plugin_names.size() == runtime::slot_count);
inline constexpr std::wstring_view retired_plugin = L"workspace.dll";
} // namespace ark::app

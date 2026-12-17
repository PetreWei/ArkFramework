#pragma once
#include <windows.h>
#include <ark/directory_id.h>
#include <filesystem>
#include <string>
#include "loader/scoped_handle.h"
#include "launcher_status.h"

namespace ark::companion {
// One-way cancellation only. A standalone diagnostic session never opens this event.
inline std::wstring stop_name(const std::filesystem::path& root) {
    const auto id = runtime::directory_id(root);
    return id.empty() ? id : L"Local\\ArkFramework.Companion.Stop." + id;
}
// Lifetime marker only. Legacy and standalone diagnostics do not publish it.
inline std::wstring managed_name(const std::filesystem::path& root) {
    const auto name = stop_name(root);
    return name.empty() ? name : name + L".Managed";
}
inline bool managed(const std::filesystem::path& root) {
    const auto name = managed_name(root);
    if (name.empty()) return false;
    loader::ScopedHandle marker(OpenEventW(SYNCHRONIZE, FALSE, name.c_str()));
    return marker.valid();
}
inline bool is_waiting(launcher::Phase phase) {
    return phase == launcher::Phase::Waiting || phase == launcher::Phase::RestartRequired;
}
inline bool waiting(const std::filesystem::path& root) {
    return is_waiting(launcher::read(root).phase) && managed(root);
}
} // namespace ark::companion

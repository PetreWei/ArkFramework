#pragma once
#include "../runtime_status.h"

namespace ark::web {
// Restrict inspection to the Unity window belonging to this runtime's core.
// No focus changes, window messages or cross-process reads.
inline bool runtime_window_minimized(const std::filesystem::path& root) {
    runtime::Channel channel(root, false);
    if (!channel.fresh() || channel.get()->states[1] != runtime::Active) return false;
    const auto pid = static_cast<DWORD>(channel.get()->pid);
    HWND window = nullptr;
    while ((window = FindWindowExW(nullptr, window, L"UnityWndClass", nullptr))) {
        DWORD owner = 0;
        GetWindowThreadProcessId(window, &owner);
        if (owner == pid && IsWindowVisible(window)) return IsIconic(window) != FALSE;
    }
    return false;
}
} // namespace ark::web

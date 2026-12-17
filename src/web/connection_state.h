#pragma once
#include <cstdint>

namespace ark::web {
// Stable values exposed by /api/v1/system.
enum class LauncherState {
    Unavailable = 0, Ready = 1, Running = 2, Connected = 3, Missing = 4, Failed = 5,
    GameOpen = 6, Waiting = 7, RestartRequired = 8, Loading = 9, SessionFailed = 10
};
inline constexpr const char* connectionKey(LauncherState state) {
    switch (state) {
    case LauncherState::Unavailable: return "web";
    case LauncherState::Ready: return "closed";
    case LauncherState::Running: return "starting";
    case LauncherState::Connected: return "core";
    case LauncherState::Missing: return "missing";
    case LauncherState::Failed: return "failed";
    case LauncherState::GameOpen: return "gameFirst";
    case LauncherState::Waiting: return "waiting";
    case LauncherState::RestartRequired: return "restart";
    case LauncherState::Loading: return "loading";
    case LauncherState::SessionFailed: return "failed";
    }
    return "offline";
}

inline const char* connectionLabel(LauncherState state) {
    switch (state) {
    case LauncherState::Ready: return "Ready";
    case LauncherState::Running: return "Starting";
    case LauncherState::Connected: return "Connected";
    case LauncherState::Missing: return "Missing runtime files";
    case LauncherState::Failed: return "Request failed";
    case LauncherState::GameOpen: return "Game open";
    case LauncherState::Waiting: return "Waiting";
    case LauncherState::RestartRequired: return "Restart required";
    case LauncherState::Loading: return "Loading";
    case LauncherState::SessionFailed: return "Session failed";
    default: return "Unavailable";
    }
}

// The observed PID is used only for deduplicating local tray notifications.
// The optional error carries a failed launch attempt to the host; it is not
// stored in the tray reminder state.
struct Observation {
    LauncherState state;
    std::uint32_t gamePid;
    std::uint32_t error;
    constexpr Observation(LauncherState value, std::uint32_t pid = 0, std::uint32_t code = 0)
        : state(value), gamePid(pid), error(code) {}
};

class ConnectionReminder {
    std::uint32_t announced_{};
public:
    bool observe(Observation current) {
        if (current.state == LauncherState::Ready) announced_ = 0;
        if (current.state != LauncherState::GameOpen || !current.gamePid || current.gamePid == announced_)
            return false;
        announced_ = current.gamePid;
        return true;
    }
};
} // namespace ark::web

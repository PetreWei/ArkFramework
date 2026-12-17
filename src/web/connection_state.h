#pragma once
#include <cstdint>

namespace ark::web {
// Stable values exposed by /api/v1/system.
enum class ConnectionState {
    Unavailable = 0, Ready = 1, Running = 2, Connected = 3, Missing = 4, Failed = 5,
    GameOpen = 6, Waiting = 7, RestartRequired = 8, Loading = 9, SessionFailed = 10
};
inline constexpr const char* connectionKey(ConnectionState state) {
    switch (state) {
    case ConnectionState::Unavailable: return "web";
    case ConnectionState::Ready: return "closed";
    case ConnectionState::Running: return "starting";
    case ConnectionState::Connected: return "core";
    case ConnectionState::Missing: return "missing";
    case ConnectionState::Failed: return "failed";
    case ConnectionState::GameOpen: return "gameFirst";
    case ConnectionState::Waiting: return "waiting";
    case ConnectionState::RestartRequired: return "restart";
    case ConnectionState::Loading: return "loading";
    case ConnectionState::SessionFailed: return "failed";
    }
    return "offline";
}

inline const char* connectionLabel(ConnectionState state) {
    switch (state) {
    case ConnectionState::Ready: return "Ready";
    case ConnectionState::Running: return "Starting";
    case ConnectionState::Connected: return "Connected";
    case ConnectionState::Missing: return "Missing runtime files";
    case ConnectionState::Failed: return "Request failed";
    case ConnectionState::GameOpen: return "Game open";
    case ConnectionState::Waiting: return "Waiting";
    case ConnectionState::RestartRequired: return "Restart required";
    case ConnectionState::Loading: return "Loading";
    case ConnectionState::SessionFailed: return "Session failed";
    default: return "Unavailable";
    }
}

// The observed PID is used only for deduplicating local tray notifications.
// The optional error carries a failed launch attempt to the host; it is not
// stored in the tray reminder state.
struct Observation {
    ConnectionState state;
    std::uint32_t gamePid;
    std::uint32_t error;
    constexpr Observation(ConnectionState value, std::uint32_t pid = 0, std::uint32_t code = 0)
        : state(value), gamePid(pid), error(code) {}
};

class ConnectionReminder {
    std::uint32_t announced_{};
public:
    bool observe(Observation current) {
        if (current.state == ConnectionState::Ready) announced_ = 0;
        if (current.state != ConnectionState::GameOpen || !current.gamePid || current.gamePid == announced_)
            return false;
        announced_ = current.gamePid;
        return true;
    }
};
} // namespace ark::web

#pragma once
#include <cstdint>

namespace ark::web {
// Stable values exposed by /api/v1/system.
enum class LauncherState {
    Unavailable = 0, Ready = 1, Running = 2, Connected = 3, Missing = 4, Failed = 5,
    GameOpen = 6, Waiting = 7, RestartRequired = 8, Loading = 9, SessionFailed = 10
};
// The observed PID is used only for deduplicating local tray notifications.
struct Observation {
    LauncherState state;
    std::uint32_t gamePid;
    constexpr Observation(LauncherState value, std::uint32_t pid = 0) : state(value), gamePid(pid) {}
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

#pragma once
#include <filesystem>
#include <cstdint>
#include <functional>
#include <string>

namespace ark::web {
// Open is invoked on startup and reactivation. Never persist or log the URL.
using Open = std::function<bool(const std::string&)>;
int serve(const std::filesystem::path& root, const Open& open, int idleSeconds = 60);
// The host loop owns the callback. HTTP and the tray read status through StatusBroker.
// Stable values exposed by /api/v1/system.
enum class LauncherState {
    Unavailable = 0, Ready = 1, Running = 2, Connected = 3, Missing = 4, Failed = 5,
    GameOpen = 6, Waiting = 7, RestartRequired = 8, Loading = 9, SessionFailed = 10
};
enum class CompanionAction { Inspect, Enable };
// The observed PID is used only for deduplicating local tray notifications.
struct Observation {
    LauncherState state;
    std::uint32_t gamePid;
    constexpr Observation(LauncherState value, std::uint32_t pid = 0) : state(value), gamePid(pid) {}
};
using Launcher = std::function<Observation(CompanionAction)>;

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
// One host per Windows session. A repeated launch signals the owner and exits.
int serve_single(const std::filesystem::path& root, const Open& open,
                 const wchar_t* eventName = L"Local\\ArkFramework.Web.Activate",
                 const Launcher& launcher = {},
                 const std::function<bool()>& confirmUpdate = {});
} // namespace ark::web

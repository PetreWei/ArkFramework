#pragma once
#include <filesystem>
#include <functional>
#include <string>

namespace ark::web {
// Open is invoked on startup and reactivation. Never persist or log the URL.
using Open = std::function<bool(const std::string&)>;
int serve(const std::filesystem::path& root, const Open& open, int idleSeconds = 60);
// Only the local tray dispatches this callback. HTTP can read readiness only.
// Stable values exposed by /api/v1/system.
enum class LauncherState {
    Unavailable = 0, Ready = 1, Running = 2, Connected = 3, Missing = 4, Failed = 5,
    GameOpen = 6, Waiting = 7, RestartRequired = 8, Loading = 9, SessionFailed = 10
};
enum class CompanionAction { Inspect, Enable };
using Launcher = std::function<LauncherState(CompanionAction)>;
// One host per Windows session. A repeated launch signals the owner and exits.
int serve_single(const std::filesystem::path& root, const Open& open,
                 const wchar_t* eventName = L"Local\\ArkFramework.Web.Activate",
                 const Launcher& launcher = {},
                 const std::function<bool()>& confirmUpdate = {});
} // namespace ark::web

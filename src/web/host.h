#pragma once
#include <filesystem>
#include "connection_state.h"
#include <functional>
#include <string>

namespace ark::web {
// Open is invoked on startup and reactivation. Never persist or log the URL.
using Open = std::function<bool(const std::string&)>;
int serve(const std::filesystem::path& root, const Open& open, int idleSeconds = 60);
// The host loop owns the callback. HTTP handlers may only queue the fixed
// connect command through ConnectionBroker; HTTP and the tray read status
// through the read-only StatusBroker.
enum class CompanionAction { Inspect, Enable };
using Launcher = std::function<Observation(CompanionAction)>;

// One host per Windows session. A repeated launch signals the owner and exits.
int serve_single(const std::filesystem::path& root, const Open& open,
                 const wchar_t* eventName = L"Local\\ArkFramework.Web.Activate",
                 const Launcher& launcher = {},
                 const std::function<bool()>& confirmUpdate = {});
} // namespace ark::web

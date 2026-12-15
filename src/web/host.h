#pragma once
#include <filesystem>
#include <functional>
#include <string>

namespace ark::web {
// Open is invoked on startup and reactivation. Never persist or log the URL.
using Open = std::function<bool(const std::string&)>;
int serve(const std::filesystem::path& root, const Open& open, int idleSeconds = 60);
// One host per Windows session. A repeated launch signals the owner and exits.
int serve_single(const std::filesystem::path& root, const Open& open,
                 const wchar_t* eventName = L"Local\\ArkFramework.Web.Activate");
} // namespace ark::web

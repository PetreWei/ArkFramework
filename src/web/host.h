#pragma once
#include <filesystem>
#include <functional>
#include <string>

namespace ark::web {
// The callback receives the launch URL once the listener is ready. Never log it.
using Open = std::function<bool(const std::string&)>;
int serve(const std::filesystem::path& root, const Open& open, int idleSeconds = 60);
} // namespace ark::web

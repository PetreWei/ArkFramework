#pragma once
#include <filesystem>
#include <memory>
#include <string_view>

namespace ark::core {
class PluginManager;

// The host supplies these two functions at link time. File safety checks
// always run in the manager before the host can further restrict a leaf.
bool permitted_plugin(std::wstring_view normalized_leaf);

struct PluginControl {
    virtual ~PluginControl() = default;
    virtual void poll() = 0;
};

// Created and destroyed on the plugin worker. A host without controls can return null.
std::unique_ptr<PluginControl> open_plugin_control(PluginManager& manager,
                                                   const std::filesystem::path& root);
} // namespace ark::core

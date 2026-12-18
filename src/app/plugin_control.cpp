#include "plugin_policy.h"
#include <vector>
#include "../core/plugin_control.h"
#include "../core/plugin_manager.h"

namespace ark::core {
bool permitted_plugin(std::wstring_view normalized_leaf) {
    return normalized_leaf != app::retired_plugin;
}

namespace {
class WorkbenchControl final : public PluginControl {
    PluginManager& manager_;
    runtime::Channel channel_;
    std::vector<bool> known_;
    // Never resolve command targets from the writable status mapping.
    std::vector<std::string> files_;

    void discover(const std::string& file) {
        if (files_.size() > runtime::max_id || !app::manageable(file)) return;
        for (size_t i = 1; i < files_.size(); ++i)
            if (!_stricmp(files_[i].c_str(), file.c_str())) return;
        const size_t id = files_.size();
        auto* page = channel_.page(id);
        if (!page) return;
        strcpy_s(page->names[id % runtime::page_size], file.c_str());
        files_.push_back(file);
        known_.push_back(true);
    }
    ULONGLONG next_update_ = 0;

    void publish() {
        auto* status = channel_.get();
        if (!status) return;
        const auto snapshot = manager_.views();
        for (const auto& view : snapshot) if (view.active) discover(view.file);
        for (size_t i = 1; i < files_.size(); ++i) {
            auto state = known_[i] ? runtime::Inactive : runtime::Missing;
            for (const auto& view : snapshot) {
                if (_stricmp(view.file.c_str(), files_[i].c_str())) continue;
                known_[i] = true;
                state = view.active ? runtime::Active :
                        view.state == PluginState::Failed ? runtime::Failed :
                        view.state == PluginState::Unloaded ? runtime::Inactive : runtime::Busy;
                break;
            }
            InterlockedExchange(&channel_.page(i)->states[i % runtime::page_size], state);
        }
        InterlockedExchange(&status->count, static_cast<LONG>(files_.size()));
        const auto now = GetTickCount64();
        InterlockedExchange64(&status->tick, static_cast<LONG64>(now));
        next_update_ = now + 500;
    }

public:
    WorkbenchControl(PluginManager& manager, const std::filesystem::path& root)
        : manager_(manager), channel_(root, true) {
        for (const auto& entry : app::registry) files_.emplace_back(entry.file);
        known_.resize(files_.size());
        publish();
    }

    void poll() override {
        auto* status = channel_.get();
        if (!status) return;
        if (status->command > 0) {
            const LONG cmd = InterlockedExchange(&status->command, -1);
            const size_t index = static_cast<unsigned>(cmd) / 10;
            const auto action = cmd % 10;
            bool ok = false;
            if (channel_.fresh() && index > 0 && index < known_.size() && known_[index]) {
                const auto* file = files_[index].c_str();
                if (action == runtime::Reload) ok = manager_.reload_now(file);
                if (action == runtime::Unload) ok = manager_.unload_now(file);
                if (action == runtime::Load) ok = manager_.load_now(file);
            }
            publish();
            InterlockedExchange(&status->result, ok ? 1 : -1);
            InterlockedExchange(&status->command, 0);
        }
        if (GetTickCount64() >= next_update_) publish();
    }
};
} // namespace

std::unique_ptr<PluginControl> open_plugin_control(PluginManager& manager,
                                                   const std::filesystem::path& root) {
    return std::make_unique<WorkbenchControl>(manager, root);
}
} // namespace ark::core

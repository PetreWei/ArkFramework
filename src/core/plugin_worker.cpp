#include <algorithm>
#include <chrono>
#include <exception>
#include <map>
#include <utility>

#include "plugin_manager.h"
#include "../runtime_status.h"
#include "plugin_support.h"

namespace ark::core {

using namespace plugin_detail;

namespace {

constexpr auto kWorkerPollInterval = std::chrono::milliseconds(25);
constexpr auto kDirectoryScanInterval = std::chrono::milliseconds(500);

} // namespace

// File stamps observed by the auto-reload directory poll. A changed stamp must
// be seen twice in a row before a reload is requested, so a DLL that is still
// being written is not loaded half-finished.
struct PluginManager::DirectoryWatch {
    using Stamp = std::pair<std::filesystem::file_time_type, uintmax_t>;

    std::map<std::string, Stamp> seen;
    std::map<std::string, Stamp> pending;
    std::chrono::steady_clock::time_point next_scan = std::chrono::steady_clock::now();
};

void PluginManager::request(std::string operation, std::string filename) {
    if (operation != "scan" && !is_leaf_dll(from_utf8(filename))) {
        return;
    }
    std::lock_guard lock(mutex_);
    requests_.push_back({std::move(operation), std::move(filename)});
}

bool PluginManager::request_ui_reload(const std::string& filename) {
    if (!is_leaf_dll(from_utf8(filename))) {
        return false;
    }
    std::lock_guard lock(mutex_);
    if (reload_notice_.state == ReloadNotice::State::Pending) {
        return false;
    }
    requests_.push_back({"reload", filename, true});
    reload_notice_ = {ReloadNotice::State::Pending, filename, reload_notice_.serial + 1};
    return true;
}

ReloadNotice PluginManager::reload_notice() {
    std::lock_guard lock(mutex_);
    return reload_notice_;
}

void PluginManager::scan() {
    // A directory temporarily missing during deployment must not kill the worker.
    std::error_code error;
    for (std::filesystem::directory_iterator it(root_ / "plugins", error), end;
         !error && it != end; it.increment(error)) {
        std::error_code entry_error;
        if (runtime::browser_build && path_key(it->path().filename()) == L"workspace.dll") continue;
        if (is_leaf_dll(it->path().filename()) && it->is_regular_file(entry_error)) {
            load_now(it->path().filename());
        }
        if (entry_error) {
            log(kLogWarning, "Plugin entry unavailable: " + entry_error.message());
        }
    }
    if (error) {
        log(kLogWarning, "Plugin scan failed: " + error.message());
    }
}

void PluginManager::start() {
    if (running_.exchange(true)) {
        return;
    }
    worker_ = std::thread([this] {
        try {
            run();
        } catch (const std::exception& error) {
            log(kLogError, std::string("Plugin worker: ") + error.what());
            std::lock_guard lock(mutex_);
            running_ = false;
            if (reload_notice_.state == ReloadNotice::State::Pending) {
                reload_notice_.state = ReloadNotice::State::Failed;
            }
        }
    });
}

void PluginManager::run() {
    scan();
    DirectoryWatch watch;
    runtime::Channel channel(root_, true);
    auto* status = channel.get();
    std::array<bool, runtime::names.size()> known{};
    auto update = [&] {
        if (!status) return;
        const auto snapshot = views();
        for (size_t i = 0; i < known.size(); ++i) {
            auto state = known[i] ? runtime::Inactive : runtime::Missing;
            for (const auto& view : snapshot) {
                if (_stricmp(view.file.c_str(), runtime::names[i])) continue;
                known[i] = true;
                state = view.active ? runtime::Active :
                        view.state == PluginState::Failed ? runtime::Failed :
                        view.state == PluginState::Unloaded ? runtime::Inactive : runtime::Busy;
                break;
            }
            InterlockedExchange(&status->states[i], state);
        }
        InterlockedExchange(&status->web, browser_only_);
        InterlockedExchange64(&status->tick, static_cast<LONG64>(GetTickCount64()));
    };
    update();
    while (running_) {
        process_requests();
        if (status && status->command > 0) {
            const LONG cmd = InterlockedExchange(&status->command, -1);
            const size_t index = static_cast<unsigned>(cmd) / 10;
            const auto action = cmd % 10;
            bool ok = false;
            if (channel.fresh() && index < known.size() && known[index]) {
                const auto* file = runtime::names[index];
                if (action == runtime::Reload) ok = reload_now(file);
                if (action == runtime::Unload) ok = unload_now(file);
                if (action == runtime::Load) ok = load_now(file);
            }
            update();
            InterlockedExchange(&status->result, ok ? 1 : -1);
            InterlockedExchange(&status->command, 0);
        }
        if (!preferences_.flush()) {
            log(kLogWarning, "Could not save ui-settings.txt");
        }
        if (std::chrono::steady_clock::now() >= watch.next_scan) {
            poll_plugin_directory(watch);
            update();
        }
        std::this_thread::sleep_for(kWorkerPollInterval);
    }
}

void PluginManager::process_requests() {
    std::deque<Request> requests;
    {
        std::lock_guard lock(mutex_);
        requests.swap(requests_);
    }
    for (size_t index = 0; index < requests.size();) {
        const auto& operation = requests[index].operation;
        const auto& filename = requests[index].filename;
        if (operation == "reload") {
            index = process_reload_batch(requests, index);
            continue;
        }
        if (operation == "scan") {
            scan();
        } else if (operation == "load") {
            load_now(from_utf8(filename));
        } else if (operation == "unload") {
            unload_now(filename);
        }
        ++index;
    }
}

// Coalesces consecutive reload requests starting at `begin` and returns the
// index after them. Providers are reloaded first so a single accepted or
// refused cascade covers its queued consumers.
size_t PluginManager::process_reload_batch(const std::deque<Request>& requests, size_t begin) {
    size_t end = begin;
    std::wstring interactive;
    std::map<std::wstring, std::string> wanted;
    while (end < requests.size() && requests[end].operation == "reload") {
        const auto key = path_key(from_utf8(requests[end].filename));
        wanted[key] = requests[end].filename;
        if (requests[end].interactive) {
            interactive = key;
        }
        ++end;
    }

    std::map<std::wstring, std::vector<std::wstring>> graph;
    {
        std::lock_guard lock(mutex_);
        for (auto& plugin : plugins_) {
            std::lock_guard owner_lock(plugin->mutex);
            if (plugin->state != PluginState::Loading) {
                graph[plugin->key] = plugin->dependencies;
            }
        }
    }

    std::map<std::wstring, bool> visited;
    std::vector<std::wstring> providers_first;
    auto visit = [&](auto&& self, const std::wstring& name) -> void {
        if (visited[name]) {
            return;
        }
        visited[name] = true;
        if (auto found = graph.find(name); found != graph.end()) {
            for (auto& dependency : found->second) {
                self(self, dependency);
            }
        }
        if (wanted.contains(name)) {
            providers_first.push_back(name);
        }
    };
    for (auto& [name, filename] : wanted) {
        visit(visit, name);
    }

    std::vector<std::wstring> handled;
    for (auto& name : providers_first) {
        if (std::find(handled.begin(), handled.end(), name) == handled.end()) {
            const auto before = handled.size();
            const bool ok = reload_now(wanted.at(name), kRundownTimeoutMs, &handled);
            // A provider's veto also settles an interactive reload of its consumer.
            if (!interactive.empty() &&
                (name == interactive ||
                 std::find(handled.begin() + before, handled.end(), interactive) != handled.end())) {
                std::lock_guard lock(mutex_);
                reload_notice_.state = ok ? ReloadNotice::State::Succeeded
                                          : ReloadNotice::State::Failed;
                interactive.clear();
            }
        }
    }
    return end;
}

void PluginManager::poll_plugin_directory(DirectoryWatch& watch) {
    watch.next_scan = std::chrono::steady_clock::now() + kDirectoryScanInterval;
    const bool all = auto_reload.load();
    if (runtime::browser_build && !all) return;
    std::map<std::string, DirectoryWatch::Stamp> current;
    std::error_code error;
    const auto directory = root_ / "plugins";
    // A layout-only rebuild must not restart capture or other active plugins.
    // Never interpret an incomplete directory scan as a deletion.
    for (std::filesystem::directory_iterator it(directory, error), end;
         !error && it != end; it.increment(error)) {
        const auto leaf = it->path().filename();
        if (runtime::browser_build && path_key(leaf) == L"workspace.dll") continue;
        if (!is_leaf_dll(leaf) || (!all && path_key(leaf) != L"workspace.dll")) {
            continue;
        }
        if (!it->is_regular_file(error)) {
            if (error) {
                return;
            }
            continue;
        }
        const auto time = it->last_write_time(error);
        if (error) {
            return;
        }
        const auto size = it->file_size(error);
        if (error) {
            return;
        }
        current[to_utf8(leaf)] = {time, size};
    }
    if (error) {
        return;
    }
    for (const auto& [name, stamp] : current) {
        if (!watch.seen.contains(name)) {
            watch.seen[name] = stamp;
            request("load", name);
        } else if (watch.seen[name] != stamp) {
            if (watch.pending.contains(name) && watch.pending[name] == stamp) {
                request("reload", name);
                watch.seen[name] = stamp;
                watch.pending.erase(name);
            } else {
                watch.pending[name] = stamp;
            }
        } else {
            watch.pending.erase(name);
        }
    }
    for (auto& [name, stamp] : watch.seen) {
        if (!current.contains(name) && (all || path_key(from_utf8(name)) == L"workspace.dll")) {
            request("unload", name);
        }
    }
    std::erase_if(watch.seen, [&](const auto& item) { return !current.contains(item.first); });
    std::erase_if(watch.pending, [&](const auto& item) { return !current.contains(item.first); });
}

} // namespace ark::core

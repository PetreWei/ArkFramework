#include <algorithm>
#include <chrono>
#include <exception>
#include <map>
#include <utility>

#include "plugin_manager.h"
#include "plugin_control.h"
#include "plugin_support.h"

namespace ark::core {

using namespace plugin_detail;

namespace {

constexpr auto kWorkerPollInterval = std::chrono::milliseconds(25);

} // namespace

void PluginManager::request(std::string operation, std::string filename) {
    if (operation != "scan" && !is_leaf_dll(from_utf8(filename))) {
        return;
    }
    std::lock_guard lock(mutex_);
    if (worker_failed_) return;
    requests_.push_back({std::move(operation), std::move(filename)});
}

void PluginManager::scan() {
    // A directory temporarily missing during deployment must not kill the worker.
    std::error_code error;
    for (std::filesystem::directory_iterator it(root_ / "plugins", error), end;
         !error && it != end; it.increment(error)) {
        std::error_code entry_error;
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

void PluginManager::start(ControlFactory factory) {
    if (worker_failed_ || running_.exchange(true)) return;
    worker_ = std::thread([this, factory] {
        try {
            run(factory);
        } catch (...) {
            worker_failed_ = true;
            running_ = false;
            {
                std::lock_guard lock(mutex_);
                requests_.clear();
            }
            try { throw; }
            catch (const std::exception& error) {
                log(kLogError, std::string("Plugin worker stopped: ") + error.what());
            } catch (...) { log(kLogError, "Plugin worker stopped unexpectedly"); }
        }
    });
}

void PluginManager::run(ControlFactory factory) {
    scan();
    auto control = factory(*this, root_);
    while (running_) {
        process_requests();
        if (control) control->poll();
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
    std::map<std::wstring, std::string> wanted;
    while (end < requests.size() && requests[end].operation == "reload") {
        const auto key = path_key(from_utf8(requests[end].filename));
        wanted[key] = requests[end].filename;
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
            reload_now(wanted.at(name), kRundownTimeoutMs, &handled);
        }
    }
    return end;
}

} // namespace ark::core

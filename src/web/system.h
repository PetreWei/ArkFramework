#pragma once
#include <ark/runtime_paths.h>
#include "connection_request_queue.h"
#include "../runtime/runtime_files.h"
#include "../app/plugin_policy.h"
#include "../runtime/game_window.h"
#include <algorithm>
#include <fstream>
#include <set>
#include <mutex>
#include <thread>
#include <chrono>

namespace ark::web {
namespace fs = std::filesystem;

class System {
    fs::path root_;
    std::mutex commands_;
    fs::path config() const { return ark::paths::config(root_, "workspace.ini"); }
public:
    explicit System(fs::path root) : root_(std::move(root)) {}

    bool save(const std::string& key, const std::string& value) {
        if (key=="locale") {
            if (value!="zh-CN" && value!="zh-TW" && value!="en" && value!="ja" && value!="ko") return false;
        } else if ((key!="english" && key!="compact") || (value!="0" && value!="1")) return false;
        return WritePrivateProfileStringW(L"ui", std::wstring(key.begin(), key.end()).c_str(),
                                          std::wstring(value.begin(),value.end()).c_str(), config().c_str());
    }

    std::string describe(bool tray, const ConnectionSnapshot& connection, const std::string& build) const {
        const auto& session = connection.session;
        runtime::Channel channel(root_, false);
        auto* s = channel.fresh() ? channel.get() : nullptr;
        const auto files = runtime::inspect_files(root_);
        std::string missing;
        for (const auto& file : files.missing) {
            if (!missing.empty()) missing += ',';
            missing += '"' + file + '"';
        }
        auto setting = [&](const wchar_t* key) {
            return GetPrivateProfileIntW(L"ui", key, 0, config().c_str()) == 1;
        };
        wchar_t language[16]{};
        GetPrivateProfileStringW(L"ui",L"locale",L"",language,16,config().c_str());
        std::string locale;
        for(const std::string code : {"zh-CN","zh-TW","en","ja","ko"})
            if (std::wstring(code.begin(),code.end())==language) locale=code;
        std::string out = "{\"pid\":" + std::to_string(GetCurrentProcessId()) +
            ",\"build\":\"" + build + "\"" +
            ",\"tray\":" + std::to_string(tray) +
            ",\"phase\":" + std::to_string(static_cast<DWORD>(session.phase)) +
            ",\"managed\":" + std::to_string(connection.managed) +
            ",\"launchFailed\":" + std::to_string(session.failed) +
            ",\"launchError\":" + std::to_string(session.error) +
            ",\"lastFailure\":" + (connection.lastFailure.observedAtMs && !s
                ? "{\"code\":" + std::to_string(connection.lastFailure.code) +
                  ",\"observedAtMs\":" + std::to_string(connection.lastFailure.observedAtMs) + "}"
                : "null") +
            ",\"launcher\":" + std::to_string(static_cast<int>(connection.state())) +
            ",\"connection\":{\"state\":\"" + connectionKey(s ? ConnectionState::Connected : connection.state()) +
            "\",\"canAuthorize\":" + (!s && missing.empty() && ConnectionRequestQueue::available(connection) ? "true" : "false") +
            ",\"canCancel\":" + (!s && connection.managedWait() ? "true" : "false") + "}" +
            ",\"native\":" + std::to_string(s ? s->pid : 0) +
            ",\"missingFiles\":[" + missing + "]" +
            ",\"locale\":\"" + locale + "\"" +
            ",\"english\":" + std::to_string(setting(L"english")) +
            ",\"compact\":" + std::to_string(setting(L"compact")) +
            ",\"plugins\":[";
        for (size_t i = 1; i < std::size(app::registry); ++i) {
            std::error_code ec;
            auto file = root_ / "plugins" / app::registry[i].file;
            bool installed = fs::is_regular_file(file, ec);
            if (i > 1) out += ',';
            out += "{\"id\":" + std::to_string(i) + ",\"key\":\"" + app::registry[i].key + "\",\"name\":\"" + std::string(app::registry[i].file) + "\",\"installed\":" +
                   std::to_string(installed) + ",\"state\":" +
                   std::to_string(s ? s->states[i] : 0) + "}";
        }
        // Disk inventory alone grants no control rights.
        std::set<std::string> extras;
        std::error_code ec;
        for (fs::directory_iterator it(root_/"plugins",ec), end; !ec && it!=end; it.increment(ec)) {
            if (!it->is_regular_file(ec)) continue;
            const auto leaf=it->path().filename();
            if (_wcsicmp(leaf.extension().c_str(), L".dll") == 0 &&
                _wcsicmp(leaf.c_str(), app::retired_plugin.data()) != 0 &&
                leaf.native().find_first_not_of(L"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._- ")==std::wstring::npos) {
                const auto name=leaf.string();
                bool managed=false;
                for (auto plugin:app::registry) if (!_stricmp(name.c_str(),plugin.file)) managed=true;
                if (!managed) extras.insert(name);
            }
        }
        if (s) for (size_t i = std::size(app::registry); i <= runtime::max_id && i < static_cast<size_t>(s->count); ++i) {
            auto* page = channel.page(i);
            if (!page) break;
            const auto offset = i % runtime::page_size;
            const auto state = InterlockedCompareExchange(&page->states[offset], 0, 0);
            if (!state) continue;
            const auto& leaf = page->names[offset];
            std::string name(leaf, strnlen_s(leaf, sizeof leaf));
            if (!app::manageable(name)) continue;
            auto it = std::find_if(extras.begin(), extras.end(), [&](const auto& f) {
                return !_stricmp(f.c_str(), name.c_str());
            });
            const bool installed = it != extras.end();
            if (installed) extras.erase(it);
            out += ",{\"id\":" + std::to_string(i) + ",\"key\":\"file:" + name +
                   "\",\"name\":\"" + name + "\",\"installed\":" + std::to_string(installed) +
                   ",\"state\":" + std::to_string(state) + "}";
        }
        for (const auto& name:extras)
            out += ",{\"id\":0,\"key\":\"file:"+name+"\",\"name\":\""+name+"\",\"installed\":1,\"state\":0}";
        return out + "]}";
    }

    int change(size_t id, int action, const std::string& pid) {
        using namespace std::chrono_literals;
        if (id == 0) return 400;
        if (id > runtime::max_id || action < runtime::Load || action > runtime::Reload)
            return 400;
        std::unique_lock lock(commands_, std::try_to_lock);
        if (!lock) return 409;
        runtime::Channel channel(root_, false);
        if (!channel.fresh()) return 503;
        auto* s = channel.get();
        if (std::to_string(s->pid) != pid || s->count <= static_cast<LONG>(id)) return 409;
        auto* page = channel.page(id);
        if (!page) return 409;
        const auto state = page->states[id % runtime::page_size];
        if (!state || state == runtime::Busy)
            return 409;
        if (runtime_window_minimized(root_)) return 409;
        const LONG command = static_cast<LONG>(id * 10 + action);
        if (InterlockedCompareExchange(&s->command, command, 0) != 0) return 409;
        for (int i = 0; i < 240; ++i) {
            std::this_thread::sleep_for(25ms);
            if (InterlockedCompareExchange(&s->command, 0, 0) == 0)
                return s->result == 1 ? 204 : 409;
        }
        // Cancel only an unclaimed operation. Never retry an uncertain result.
        InterlockedCompareExchange(&s->command, 0, command);
        return 504;
    }

    std::string logs() const {
        std::ifstream input(root_ / "logs" / "ArkFramework.log", std::ios::binary | std::ios::ate);
        if (!input) return {};
        const std::streamoff end = input.tellg();
        if (end <= 0) return {};
        constexpr std::streamoff max = 96 * 1024;
        const auto start = end > max ? end - max : 0;
        bool partial = false;
        if (start) {
            input.seekg(start - 1);
            partial = input.get() != '\n';
        } else {
            input.seekg(0);
        }
        std::string tail(static_cast<size_t>(end - start), '\0');
        input.read(tail.data(), tail.size());
        tail.resize(static_cast<size_t>(input.gcount()));
        if (partial) {
            const auto newline = tail.find('\n');
            if (newline == std::string::npos) return {};
            tail.erase(0, newline + 1);
        }
        return tail;
    }
};
} // namespace ark::web

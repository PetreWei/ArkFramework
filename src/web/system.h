#pragma once
#include "../launcher_status.h"
#include "../runtime_files.h"
#include <fstream>
#include <mutex>
#include <thread>
#include <chrono>

namespace ark::web {
namespace fs = std::filesystem;

class System {
    fs::path root_;
    std::mutex commands_;
    fs::path config() const { return root_ / "workspace.ini"; }
public:
    explicit System(fs::path root) : root_(std::move(root)) {}

    bool save(const std::string& key, const std::string& value) {
        if (runtime::browser_build && key == "browser") return false;
        if (key != "browser" && key != "english" && key != "compact") return false;
        if (value != "0" && value != "1") return false;
        return WritePrivateProfileStringW(L"ui", std::wstring(key.begin(), key.end()).c_str(),
                                          value == "1" ? L"1" : L"0", config().c_str());
    }

    std::string describe(bool tray, int launcher = 0, const std::string& build = {}) const {
        const auto session = ark::launcher::read(root_);
        runtime::Channel channel(root_, false);
        const auto* s = channel.fresh() ? channel.get() : nullptr;
        const auto files = runtime::inspect_files(root_);
        std::string missing;
        for (const auto& file : files.missing) {
            if (!missing.empty()) missing += ',';
            missing += '"' + file + '"';
        }
        auto setting = [&](const wchar_t* key) {
            return GetPrivateProfileIntW(L"ui", key, 0, config().c_str()) == 1;
        };
        std::string out = "{\"pid\":" + std::to_string(GetCurrentProcessId()) +
            ",\"build\":\"" + build + "\"" +
            ",\"tray\":" + std::to_string(tray) +
            ",\"phase\":" + std::to_string(static_cast<DWORD>(session.phase)) +
            ",\"launchFailed\":" + std::to_string(session.failed) +
            ",\"launchError\":" + std::to_string(session.error) +
            ",\"launcher\":" + std::to_string(launcher) +
            ",\"native\":" + std::to_string(s ? s->pid : 0) +
            ",\"headless\":" + std::to_string(s && s->web) +
            ",\"browserBuild\":" + std::to_string(runtime::browser_build) +
            ",\"browser\":" + std::to_string(files.browser) +
            ",\"missingFiles\":[" + missing + "]" +
            ",\"english\":" + std::to_string(setting(L"english")) +
            ",\"compact\":" + std::to_string(setting(L"compact")) +
            ",\"plugins\":[";
        for (size_t i = 0; i < runtime::names.size(); ++i) {
            std::error_code ec;
            auto file = root_ / "plugins" / runtime::names[i];
            bool installed = fs::is_regular_file(file, ec);
            if (i) out += ',';
            out += "{\"name\":\"" + std::string(runtime::names[i]) + "\",\"installed\":" +
                   std::to_string(installed) + ",\"state\":" +
                   std::to_string(s ? s->states[i] : 0) + "}";
        }
        return out + "]}";
    }

    int change(size_t id, int action, const std::string& pid) {
        using namespace std::chrono_literals;
        if (runtime::browser_build && id == 0) return 400;
        if (id >= runtime::names.size() || action < runtime::Load || action > runtime::Reload)
            return 400;
        std::unique_lock lock(commands_, std::try_to_lock);
        if (!lock) return 409;
        runtime::Channel channel(root_, false);
        if (!channel.fresh()) return 503;
        auto* s = channel.get();
        if (std::to_string(s->pid) != pid || !s->states[id] || s->states[id] == runtime::Busy)
            return 409;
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
        input.seekg(start);
        std::string tail(static_cast<size_t>(end - start), '\0');
        input.read(tail.data(), tail.size());
        tail.resize(static_cast<size_t>(input.gcount()));
        if (start) tail.erase(0, tail.find('\n') + 1);
        return tail;
    }
};
} // namespace ark::web

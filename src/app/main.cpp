#include "../runtime/native_ui.h"
#include "../runtime/broker_status.h"
#include <ark/runtime_paths.h>
#include <windows.h>
#include <shellapi.h>
#include <tlhelp32.h>

#include <filesystem>
#include <memory>
#include <stdexcept>
#include <string>

#include "../broker/elevation.h"
#include "../broker/game_broker.h"
#include "../broker/scoped_handle.h"
#include "../broker/target.h"
#include "../broker/win32_utils.h"
#include "host.h"
#include "provider.h"
#include "../runtime/runtime_files.h"

namespace {
using namespace ark::broker;
namespace fs = std::filesystem;

struct Session {
    DWORD gamePid = 0;
};

Session current_session() {
    Session session;
    DWORD desktop = 0;
    if (!ProcessIdToSessionId(GetCurrentProcessId(), &desktop)) {
        throw std::runtime_error("session");
    }
    ScopedHandle processes(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0));
    PROCESSENTRY32W entry{};
    entry.dwSize = sizeof(entry);
    if (!processes.valid() || !Process32FirstW(processes.get(), &entry)) {
        throw std::runtime_error("process list");
    }
    do {
        const bool game = !_wcsicmp(entry.szExeFile, kGameImageName);
        if (!game) {
            continue;
        }
        DWORD id = 0;
        if (!ProcessIdToSessionId(entry.th32ProcessID, &id) || id != desktop) {
            continue;
        }
        if (!session.gamePid || entry.th32ProcessID < session.gamePid) session.gamePid = entry.th32ProcessID;
    } while (Process32NextW(processes.get(), &entry));
    return session;
}

fs::path runtime_directory() {
    const auto base = loader_directory();
    // Installed builds keep the runtime separate. Developer builds are flat.
    const auto runtime = base / L"runtime";
    return fs::is_directory(runtime) ? runtime : base;
}

int notice(const std::wstring& text, int code) {
    MessageBoxW(nullptr, text.c_str(), L"ArkFramework",
                MB_OK | (code ? MB_ICONERROR : MB_ICONINFORMATION));
    return code;
}

bool open_browser(const std::string& url) {
    // Match only this listener's tab. Never put the session key in a title.
    const auto start = url.find_last_of(':') + 1;
    const auto port = url.substr(start, url.find('/', start) - start);
    const std::wstring marker = L"ArkFramework · Web " + std::wstring(port.begin(), port.end()) + L" · ";
    // An explicit diagnostics link must not replace an editor with unsaved changes.
    const bool diagnostics = url.find("/?view=system#") != std::string::npos;
    for (HWND w = diagnostics ? nullptr : GetTopWindow(nullptr); w; w = GetWindow(w, GW_HWNDNEXT)) {
        wchar_t title[256]{};
        if (!IsWindowVisible(w) || !GetWindowTextW(w, title, 256) ||
            !std::wstring_view(title).starts_with(marker)) continue;
        if (IsIconic(w)) ShowWindowAsync(w, SW_RESTORE);
        if (!SetForegroundWindow(w)) FlashWindow(w, TRUE);
        return true;
    }
    return reinterpret_cast<INT_PTR>(ShellExecuteA(
               nullptr, "open", url.c_str(), nullptr, nullptr, SW_SHOWNORMAL)) > 32;
}

constexpr wchar_t brokerArgs[] = L"--broker";

// Launch only the fixed broker mode. No path or arguments come from the browser.
ark::web::ConnectionController connectionController(const fs::path& root) {
    using State = ark::web::ConnectionState;
    return [root, startup = std::make_shared<StartupReport>()](
               ark::web::ConnectionAction action) mutable -> ark::web::Observation {
        try {
            ark::runtime::Channel channel(root, false);
            if (channel.fresh()) {
                startup->clear();
                return State::Connected;
            }
            ScopedHandle existing(OpenMutexW(SYNCHRONIZE, FALSE, L"Local\\ArkFramework.Interactive"));
            const bool active = existing.valid() || GetLastError() == ERROR_ACCESS_DENIED;
            if (active || startup->pending()) {
                using ark::broker::Phase;
                const auto phase = ark::broker::read(root).phase;
                if (phase != Phase::Offline && phase != Phase::Starting) {
                    startup->clear();
                } else if (const auto error = startup->poll(GetTickCount64())) {
                    return {State::Failed, 0, error};
                }
                switch (phase) {
                case Phase::Waiting: return State::Waiting;
                case Phase::RestartRequired: return State::RestartRequired;
                case Phase::Loading: return State::Loading;
                case Phase::Failed: return State::SessionFailed;
                default: return State::Running;
                }
            }
            if (!ark::runtime::inspect_files(root).missing.empty()) return State::Missing;
            const auto session = current_session();
            if (action == ark::web::ConnectionAction::Inspect) {
                return {session.gamePid ? State::GameOpen : State::Ready, session.gamePid};
            }
            if (running_framework_pid()) {
                return State::Running;
            }
            DWORD error = ERROR_SUCCESS;
            if (!relaunch_elevated(error, brokerArgs, startup.get())) {
                return {State::Failed, 0, error};
            }
            return State::Running;
        } catch (...) {
            return {State::Failed, 0, ERROR_GEN_FAILURE};
        }
    };
}

} // namespace

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR args, int) {
    const bool checkWorkspace = args && !wcscmp(args, L"--check-workspace");
    const bool check = checkWorkspace || (args && !wcscmp(args, L"--check"));
    const bool brokerMode = args && !wcscmp(args, brokerArgs);
    const bool restart = args && !wcscmp(args, L"--restart");
    const bool workbench = restart || !args || !*args || !wcscmp(args, L"--web");
    try {
        if ((workbench || checkWorkspace) && process_elevation().value_or(true)) {
            if (checkWorkspace) return ERROR_ACCESS_DENIED;
            return notice(L"Open ArkFramework from a standard Windows session without administrator privileges.",
                          ERROR_ACCESS_DENIED);
        }
        if (checkWorkspace) {
            const auto root = runtime_directory();
            if (fs::exists(root / "workspace.db")) return 2;
            auto provider = ark::web::loadProvider(root);
            if (!provider) return 3;
            std::string empty = "[null";
            for (int i = 1; i < 26; ++i) empty += ",null";
            return provider->slots() == empty + "]" ? 0 : 4;
        }
        if (brokerMode) {
            // The workbench has already obtained elevation for this fixed mode.
            // Never show a dialog or prompt again from inside the broker.
            return run_game_broker(runtime_directory());
        }
        if (workbench) {
            const auto root = runtime_directory();
            auto result = ark::web::serve_single(root, open_browser,
                L"Local\\ArkFramework.Web.Activate", connectionController(root), [] {
                    return MessageBoxW(nullptr,
                        ark::ui::switchPrompt(),
                        ark::ui::switchTitle(), MB_YESNO | MB_ICONQUESTION | MB_DEFBUTTON2) == IDYES;
                }, restart);
            if (result == 6) return notice(ark::ui::exiting(), result);
            return result ? notice(ark::ui::openFailed(), result) : 0;
        }
        if (!check) return 1;
        return ark::runtime::inspect_files(runtime_directory()).missing.empty() ? 0 : 2;
    } catch (...) {
        return check ? 6 : brokerMode ? ERROR_GEN_FAILURE : notice(ark::ui::directoryError(), 6);
    }
}

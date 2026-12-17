#include "../native_ui.h"
#include "../launcher_status.h"
#include "../companion_stop.h"
#include <ark/runtime_paths.h>
#include <windows.h>
#include <shellapi.h>
#include <tlhelp32.h>

#include <filesystem>
#include <stdexcept>
#include <string>

#include "../loader/elevation.h"
#include "../loader/interactive_session.h"
#include "../loader/scoped_handle.h"
#include "../loader/target.h"
#include "../loader/win32_utils.h"
#include "host.h"
#include "provider.h"
#include "../runtime_files.h"

namespace {
using namespace ark::loader;
namespace fs = std::filesystem;

struct Session {
    bool diagnostic_loader = false;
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
        const bool diagnostic = !_wcsicmp(entry.szExeFile, L"ArkFrameworkLoader.exe");
        if (!game && !diagnostic) {
            continue;
        }
        DWORD id = 0;
        if (!ProcessIdToSessionId(entry.th32ProcessID, &id) || id != desktop) {
            continue;
        }
        if (diagnostic) {
            session.diagnostic_loader = true;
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

DWORD ensure_status_console() {
    DWORD pid = 0;
    if (GetConsoleProcessList(&pid, 1) || AllocConsole()) {
        return ERROR_SUCCESS;
    }
    return GetLastError();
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

constexpr wchar_t managedArgs[] = L"--loader --managed";

// Reuse the native loader entry point. No path or arguments come from the browser.
ark::web::Launcher native_launcher(const fs::path& root) {
    using State = ark::web::LauncherState;
    return [root, retryAt = ULONGLONG{}, failed = false, failure = DWORD{}](
               ark::web::CompanionAction action) mutable -> ark::web::Observation {
        try {
            ark::runtime::Channel channel(root, false);
            if (channel.fresh()) return State::Connected;
            ScopedHandle existing(OpenMutexW(SYNCHRONIZE, FALSE, L"Local\\ArkFramework.Interactive"));
            if (existing.valid() || GetLastError() == ERROR_ACCESS_DENIED ||
                GetTickCount64() < retryAt) {
                using ark::launcher::Phase;
                switch (ark::launcher::read(root).phase) {
                case Phase::Waiting: return State::Waiting;
                case Phase::RestartRequired: return State::RestartRequired;
                case Phase::Loading: return State::Loading;
                case Phase::Failed: return State::SessionFailed;
                default: return State::Running;
                }
            }
            if (!ark::runtime::inspect_files(root).missing.empty()) return State::Missing;
            const auto session = current_session();
            if (session.diagnostic_loader) return State::Running;
            if (action == ark::web::CompanionAction::Inspect) {
                if (failed) return {State::Failed, 0, failure};
                return {session.gamePid ? State::GameOpen : State::Ready, session.gamePid};
            }
            if (running_framework_pid()) {
                failed = false;
                failure = 0;
                return State::Running;
            }
            DWORD error = ERROR_SUCCESS;
            if (!relaunch_elevated(error, managedArgs)) {
                failed = true;
                failure = error;
                return {State::Failed, 0, failure};
            }
            failed = false;
            failure = 0;
            retryAt = GetTickCount64() + 5000;
            return State::Running;
        } catch (...) {
            failed = true;
            failure = ERROR_GEN_FAILURE;
            return {State::Failed, 0, failure};
        }
    };
}

int run(bool check, bool managed) {
    const auto root = runtime_directory();
    const auto files = ark::runtime::inspect_files(root);
    if (check) return files.missing.empty() ? 0 : 2;
    if (!files.missing.empty()) {
        if (managed) return 2;
        std::wstring message = ark::ui::missingFiles();
        for (const auto& file : files.missing) message += L"\n" + (root / file).wstring();
        return notice(message, 2);
    }
    const auto stopName = ark::companion::stop_name(root);
    ScopedHandle stop(managed && !stopName.empty() ? OpenEventW(SYNCHRONIZE, FALSE, stopName.c_str()) : nullptr);
    if (managed && (!stop.valid() || ark::companion::stopped(stop.get()))) return 6;
    const auto session = current_session();
    if (session.gamePid && running_framework_pid()) {
        if (managed) return 0;
        return notice(ark::ui::coreRunning(), 0);
    }
    if (session.diagnostic_loader) {
        if (managed) return 0;
        return notice(ark::ui::loaderRunning(), 0);
    }

    // Only the elevated interactive instance owns the lifetime lock. The
    // original UAC caller must not block its replacement.
    constexpr auto name = L"Local\\ArkFramework.Interactive";
    if (!is_elevated()) {
        // The Web host asks Windows for elevation before starting managed mode.
        // A managed process therefore never prompts again or opens a console.
        if (managed) return 1;
        ScopedHandle existing(OpenMutexW(SYNCHRONIZE, FALSE, name));
        if (existing.valid() || GetLastError() == ERROR_ACCESS_DENIED) {
            return notice(ark::ui::checkTray(), 0);
        }
        DWORD error = 0;
        if (relaunch_elevated(error, L"--loader")) {
            return 0;
        }
        return notice(std::wstring(ark::ui::launchError()) + std::to_wstring(error), 3);
    }
    ScopedHandle lock(CreateMutexW(nullptr, FALSE, name));
    const DWORD status = GetLastError();
    if (!lock.valid()) {
        if (managed) return 1;
        return notice(ark::ui::unknown(), 4);
    }
    if (status == ERROR_ALREADY_EXISTS) {
        if (managed) return 0;
        return notice(ark::ui::alreadyRunning(), 0);
    }
    if (!managed) {
        const DWORD error = ensure_status_console();
        if (error) {
            return notice(std::wstring(ark::ui::windowError()) + std::to_wstring(error), 5);
        }
    }
    ScopedHandle marker(managed ? CreateEventW(nullptr, TRUE, FALSE,
        ark::companion::managed_name(root).c_str()) : nullptr);
    return run_interactive_session(root, stop.get());
}
} // namespace

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR args, int) {
    const bool checkWorkspace = args && !wcscmp(args, L"--check-workspace");
    const bool check = checkWorkspace || (args && !wcscmp(args, L"--check"));
    try {
        if (checkWorkspace) {
            const auto root = runtime_directory();
            if (fs::exists(root / "workspace.db")) return 2;
            auto provider = ark::web::loadProvider(root);
            if (!provider) return 3;
            std::string empty = "[null";
            for (int i = 1; i < 26; ++i) empty += ",null";
            return provider->slots() == empty + "]" ? 0 : 4;
        }
        if (!args || !*args || !wcscmp(args, L"--web")) {
            const auto root = runtime_directory();
            auto result = ark::web::serve_single(root, open_browser,
                L"Local\\ArkFramework.Web.Activate", native_launcher(root), [] {
                    return MessageBoxW(nullptr,
                        ark::ui::switchPrompt(),
                        ark::ui::switchTitle(), MB_YESNO | MB_ICONQUESTION | MB_DEFBUTTON2) == IDYES;
                });
            if (result == 6) return notice(ark::ui::exiting(), result);
            return result ? notice(ark::ui::openFailed(), result) : 0;
        }
        if (args && !wcscmp(args, L"--check-console")) {
            // Verify the linked binary too. A console build could otherwise pass by reusing stdout.
            const auto base = reinterpret_cast<const BYTE*>(instance);
            const auto dos = reinterpret_cast<const IMAGE_DOS_HEADER*>(base);
            const auto nt = reinterpret_cast<const IMAGE_NT_HEADERS*>(base + dos->e_lfanew);
            if (nt->OptionalHeader.Subsystem != IMAGE_SUBSYSTEM_WINDOWS_GUI) {
                return 7;
            }
            if (ensure_status_console() || ensure_status_console()) {
                return 5;
            }
            DWORD pid = 0;
            return GetConsoleProcessList(&pid, 1) ? 0 : 5;
        }
        const bool managed = !wcscmp(args, managedArgs);
        if (!check && !managed && wcscmp(args, L"--loader")) {
            return 1;
        }
        return run(check, managed);
    } catch (...) {
        return check ? 6 : notice(ark::ui::directoryError(), 6);
    }
}

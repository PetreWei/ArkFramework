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
#include "../runtime_status.h"

namespace {
using namespace ark::loader;
namespace fs = std::filesystem;

struct Session {
    HWND workspace = nullptr;
    bool legacy_loader = false;
    bool game = false;
};

// The offline test host uses the same window class. Match owner and session,
// never just the caption (which may also be localized).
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
        const bool legacy = !_wcsicmp(entry.szExeFile, L"ArkFrameworkLoader.exe");
        if (!game && !legacy) {
            continue;
        }
        DWORD id = 0;
        if (!ProcessIdToSessionId(entry.th32ProcessID, &id) || id != desktop) {
            continue;
        }
        if (legacy) {
            session.legacy_loader = true;
            continue;
        }
        session.game = true;
        for (HWND w = nullptr;
             (w = FindWindowExW(nullptr, w, L"ArkFramework.PluginWorkspace", nullptr));) {
            DWORD owner = 0;
            GetWindowThreadProcessId(w, &owner);
            if (owner == entry.th32ProcessID) {
                session.workspace = w;
                return session;
            }
        }
    } while (Process32NextW(processes.get(), &entry));
    return session;
}

fs::path runtime_directory() {
    const auto base = loader_directory();
#ifdef ARK_LOCAL_RUNTIME
    return base / L".tools" / L"live-workspace";
#else
    // Installed builds keep the runtime separate. Developer builds are flat.
    if (fs::is_directory(base / L"runtime")) {
        return base / L"runtime";
    }
    if (!fs::is_regular_file(base / L"ArkFramework.dll") &&
        fs::is_directory(base / L".tools" / L"live-workspace")) {
        return base / L".tools" / L"live-workspace";
    }
    return base;
#endif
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
    for (HWND w = GetTopWindow(nullptr); w; w = GetWindow(w, GW_HWNDNEXT)) {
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

constexpr const wchar_t* nativeFiles[] = {L"ArkFramework.dll", L"ArkBootstrap.dll", L"ArkImGui.dll", L"plugins\\workspace.dll"};

// Reuse the existing desktop entry point. No path or arguments come from the browser.
ark::web::Launcher native_launcher(const fs::path& root) {
    using State = ark::web::LauncherState;
    if (root != runtime_directory()) return {};
    return [root, retryAt = ULONGLONG{}, failed = false](bool start) mutable {
        try {
            ark::runtime::Channel channel(root, false);
            if (channel.fresh()) return State::Connected;
            ScopedHandle existing(OpenMutexW(SYNCHRONIZE, FALSE, L"Local\\ArkFramework.Interactive"));
            if (existing.valid() || GetLastError() == ERROR_ACCESS_DENIED ||
                GetTickCount64() < retryAt) return State::Running;
            for (auto file : nativeFiles) {
                if (!fs::is_regular_file(root / file)) return State::Missing;
            }
            if (!start) return failed ? State::Failed : State::Ready;
            if (running_framework_pid()) {
                notice(L"当前游戏已加载框架，请在 Web 工作台的系统页查看连接状态。", 0);
                return State::Running;
            }
            const auto exe = module_path(nullptr);
            const auto result = ShellExecuteW(nullptr, L"open", exe.c_str(), L"--desktop",
                                              root.c_str(), SW_SHOWNORMAL);
            failed = reinterpret_cast<INT_PTR>(result) <= 32;
            if (!failed) retryAt = GetTickCount64() + 5000;
            return failed ? State::Failed : State::Running;
        } catch (...) {
            return State::Failed;
        }
    };
}

int run(bool check) {
    const auto root = runtime_directory();
    for (auto file : nativeFiles) {
        if (!fs::is_regular_file(root / file)) {
            if (check) {
                return 2;
            }
            return notice(L"缺少运行文件，请保持程序目录完整。\n" + (root / file).wstring(), 2);
        }
    }
    const auto session = current_session();
    if (check) {
        return 0;
    }
    if (HWND w = session.workspace) {
        if (!IsWindowVisible(w)) {
            return notice(L"工作台已隐藏，请在游戏窗口按 Insert 恢复显示。", 0);
        }
        if (IsIconic(w)) {
            ShowWindowAsync(w, SW_RESTORE);
        }
        if (!SetForegroundWindow(w)) {
            FlashWindow(w, TRUE);
        }
        return 0;
    }
    if (session.game && running_framework_pid()) {
        return notice(L"框架已运行。请在 Web 工作台的「系统」页查看连接状态。", 0);
    }
    if (session.legacy_loader) {
        return notice(session.game ? L"已有加载器运行。请等待工作台出现，或按 Insert "
                                     L"查看插件。若本次游戏未加载框架，请查看原加载器提示。"
                                   : L"加载器已在等待。请从鹰角启动器开始游戏。",
                      0);
    }

    // Only the elevated interactive instance owns the lifetime lock. The
    // original UAC caller must not block its replacement.
    constexpr auto name = L"Local\\ArkFramework.Interactive";
    if (!is_elevated()) {
        ScopedHandle existing(OpenMutexW(SYNCHRONIZE, FALSE, name));
        if (existing.valid() || GetLastError() == ERROR_ACCESS_DENIED) {
            return notice(L"ArkFramework 已在运行，请查看任务栏或从鹰角启动器开始游戏。", 0);
        }
        DWORD error = 0;
        if (relaunch_elevated(error, L"--desktop")) {
            return 0;
        }
        return notice(L"未启动加载器。Windows 错误 " + std::to_wstring(error), 3);
    }
    ScopedHandle lock(CreateMutexW(nullptr, FALSE, name));
    const DWORD status = GetLastError();
    if (!lock.valid()) {
        return notice(L"无法确认当前运行状态。", 4);
    }
    if (status == ERROR_ALREADY_EXISTS) {
        return notice(L"ArkFramework 已在运行。", 0);
    }
    if (const DWORD error = ensure_status_console()) {
        return notice(L"无法创建启动状态窗口。Windows 错误 " + std::to_wstring(error), 5);
    }
    return run_interactive_session(root);
}
} // namespace

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR args, int) {
    const bool check = args && !wcscmp(args, L"--check");
    try {
        if (!args || !*args || !wcscmp(args, L"--web")) {
            auto root = runtime_directory();
            if (!fs::is_regular_file(root / L"resource-index.tsv")) {
                auto dev = loader_directory().parent_path().parent_path().parent_path();
                if (fs::is_regular_file(dev / L"CMakeLists.txt") &&
                    fs::is_regular_file(dev / L".tools/live-workspace/resource-index.tsv")) {
                    root = dev / L".tools/live-workspace";
                }
            }
            auto result = ark::web::serve_single(root, open_browser,
                L"Local\\ArkFramework.Web.Activate", native_launcher(root), [] {
                    return MessageBoxW(nullptr,
                        L"工作台程序已更换。切换到本次启动的版本？\n\n"
                        L"切换会断开旧页面。请先保存编队，未保存的草稿不会迁移。游戏不会重启。",
                        L"ArkFramework · 切换版本", MB_YESNO | MB_ICONQUESTION | MB_DEFBUTTON2) == IDYES;
                });
            if (result == 6) return notice(L"旧工作台仍在退出。请稍后重新打开。", result);
            return result ? notice(L"无法启动本地服务或默认浏览器。", result) : 0;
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
        if (!check && wcscmp(args, L"--desktop")) {
            return 1;
        }
        return run(check);
    } catch (...) {
        return check ? 6 : notice(L"无法读取运行目录或桌面会话。请检查文件和访问权限。", 6);
    }
}

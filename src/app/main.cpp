#include <windows.h>
#include <tlhelp32.h>

#include <filesystem>
#include <stdexcept>
#include <string>

#include "../loader/elevation.h"
#include "../loader/interactive_session.h"
#include "../loader/scoped_handle.h"
#include "../loader/target.h"
#include "../loader/win32_utils.h"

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
    if (fs::is_directory(base / L"runtime")) return base / L"runtime";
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

// Start the optional local simulator before inspecting the game or requesting elevation.
int offline(const fs::path& base, bool check) {
    const auto script = base / L"tools" / L"battle" / (check ? L"check.mjs" : L"server.mjs");
    const auto* programs = _wgetenv(L"ProgramFiles");
    if (!programs || !fs::is_regular_file(script)) {
        return check ? 7 : notice(L"未找到离线战斗组件，请检查 tools/battle。", 7);
    }
    const auto node = fs::path(programs) / L"nodejs" / L"node.exe";
    std::wstring command = L"\"" + node.wstring() + L"\" \"" + script.wstring() + L"\"";
    STARTUPINFOW startup{};
    startup.cb = sizeof(startup);
    PROCESS_INFORMATION child{};
    if (!CreateProcessW(node.c_str(), command.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW,
                        nullptr, base.c_str(), &startup, &child)) {
        return check ? 8 : notice(L"离线战斗需要 Node.js 22.15+（默认安装目录）。", 8);
    }
    ScopedHandle process(child.hProcess);
    ScopedHandle thread(child.hThread);
    const auto result = WaitForSingleObject(process.get(), check ? 60000 : 2400);
    if (result == WAIT_TIMEOUT && !check) return 0;
    DWORD status = 1;
    if (result == WAIT_OBJECT_0 && GetExitCodeProcess(process.get(), &status) && !status) return 0;
    return check ? 9 : notice(L"离线战斗启动失败，请检查相邻的 Universal Engine、Simulator 和本地关卡数据。", 9);
}


int run(bool check) {
    const auto root = runtime_directory();
    for (auto file :
         {L"ArkFramework.dll", L"ArkBootstrap.dll", L"ArkImGui.dll", L"plugins\\workspace.dll"}) {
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
        return notice(L"框架已运行。请在游戏内按 Insert，在设置中启用独立窗口。", 0);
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
        if (relaunch_elevated(error)) {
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
    if (!AllocConsole()) {
        return notice(L"无法创建启动状态窗口。", 5);
    }
    return run_interactive_session(root);
}
} // namespace

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR args, int) {
    const bool check = args && !wcscmp(args, L"--check");
    try {
        const auto base = loader_directory();
        if (args && !wcscmp(args, L"--battle-check")) return offline(base, true);
        if (args && !wcscmp(args, L"--battle")) return offline(base, false);
        if ((!args || !*args) && !is_elevated() &&
            fs::is_regular_file(base / L"tools" / L"battle" / L"server.mjs")) {
            const auto mode = MessageBoxW(nullptr, L"启动离线战斗？\n\n是 · 本地选关、编队和部署\n否 · 打开游戏插件工作台",
                                          L"ArkFramework", MB_YESNOCANCEL | MB_ICONQUESTION);
            if (mode == IDYES) return offline(base, false);
            if (mode != IDNO) return 0;
        }
        return run(check);
    } catch (...) {
        return check ? 6 : notice(L"无法读取运行目录或桌面会话。请检查文件和访问权限。", 6);
    }
}

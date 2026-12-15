#include "interactive_session.h"

#include <windows.h>

#include "console.h"
#include "../launcher_status.h"
#include "elevation.h"
#include "framework_loader.h"
#include "log_tail.h"
#include "process_watch.h"
#include "scoped_handle.h"
#include "win32_utils.h"

namespace ark::loader {
using launcher::Phase;

namespace {

constexpr ULONGLONG kInteractiveLoadTimeoutMs = 120000;
constexpr DWORD kLogPumpIntervalMs = 250;

// A reopened console is just a reader. Never reinitialize a running core.
bool resume_session(const std::filesystem::path& root, launcher::Publisher& status) {
    const DWORD pid = running_framework_pid();
    if (!pid) {
        return false;
    }
    status.update(Phase::Connected);
    const auto path = root / L"logs" / L"ArkFramework.log";
    LogTail log(path, pid);
    print_status(L"已连接运行中的框架（PID %lu）。", pid);
    print_status(L"仅跟随本目录下的新日志：%ls。若从其他目录启动，请使用原目录的加载器。", path.c_str());
    const auto ready = framework_object_name(L"Ready", pid);
    for (;;) {
        log.pump();
        Sleep(kLogPumpIntervalMs);
        // Drop the handle between polls so we never keep a departed session alive.
        ScopedHandle event(OpenEventW(SYNCHRONIZE, FALSE, ready.c_str()));
        if (!event.valid() || WaitForSingleObject(event.get(), 0) != WAIT_OBJECT_0) {
            break;
        }
    }
    log.pump();
    print_status(L"会话结束。如需监听下次启动，请重新打开加载器。");
    return true;
}

bool framework_files_present(const std::filesystem::path& root) {
    for (const wchar_t* name : {L"ArkFramework.dll", L"ArkImGui.dll"}) {
        if (GetFileAttributesW((root / name).c_str()) == INVALID_FILE_ATTRIBUTES) {
            print_status(L"缺少 %ls：请保持加载器所在文件夹完整。", name);
            return false;
        }
    }
    return true;
}

// Waits for one new game launch and loads it. Returns false on a watcher error that ends
// the session; a failed load only skips that game process.
bool serve_next_game(const std::filesystem::path& root, launcher::Publisher& status) {
    const bool running = is_game_running();
    status.update(running ? Phase::RestartRequired : Phase::Waiting);
    if (running) {
        print_status(L"当前游戏未检测到就绪的框架。首次载入请保持此窗口打开，再重启游戏。");
    }
    Target target{};
    LoadReport report;
    PROCESS_INFORMATION unused_test_host{};
    WatchOptions options;
    options.unbounded = true;
    if (!watch_for_new_process(target, root, options, unused_test_host, report)) {
        status.update(Phase::Failed, report.error);
        print_status(L"等待游戏时出错：%ls（Windows 错误 %lu）。",
                     utf8_to_wide(report.stage).c_str(), report.error);
        return false;
    }
    status.update(Phase::Loading);
    print_status(L"检测到游戏启动（PID %lu），正在加载……", target.pid);

    // Both are taken before loading so no early log line or exit is missed.
    LogTail log(root / L"logs" / L"ArkFramework.log", target.pid);
    ScopedHandle process(OpenProcess(SYNCHRONIZE, FALSE, target.pid));
    report = load_framework(target, root, LoadMethod::RemoteThread,
                            GetTickCount64() + kInteractiveLoadTimeoutMs);
    log.pump();
    if (!report.success) {
        status.update(Phase::Failed, report.error);
        print_status(L"加载失败：%ls（Windows 错误 %lu）。不会对同一个游戏进程重试。",
                     utf8_to_wide(report.stage).c_str(), report.error);
        return true;
    }
    status.update(Phase::Connected);
    if (runtime::web_mode(root)) {
        print_status(L"加载完成。请在 Web 工作台的「系统」页查看状态。");
    } else {
        print_status(L"加载完成。游戏内按 Insert 显示或隐藏插件界面。");
    }
    while (process.valid() &&
           WaitForSingleObject(process.get(), kLogPumpIntervalMs) == WAIT_TIMEOUT) {
        log.pump();
    }
    log.pump();
    print_status(L"游戏已退出。");
    return true;
}

} // namespace

int run_interactive_session(const std::filesystem::path& root) {
    launcher::Publisher status(root);
    SetConsoleTitleW(L"ArkFramework 加载器");
    if (resume_session(root, status)) {
        return 0;
    }
    if (!is_elevated()) {
        print_status(L"游戏以管理员权限运行，加载器需要同样的权限，正在请求……");
        DWORD error = ERROR_SUCCESS;
        if (relaunch_elevated(error)) {
            return 0;
        }
        status.update(Phase::Failed, error);
        print_status(L"未获得管理员权限（Windows 错误 %lu），无法加载。", error);
        wait_for_key_press();
        return 1;
    }
    if (!framework_files_present(root)) {
        status.update(Phase::Failed, ERROR_FILE_NOT_FOUND);
        wait_for_key_press();
        return 1;
    }
    print_status(L"ArkFramework 目录：%ls", root.c_str());
    print_status(L"插件、日志、缓存和导出都保存在这个目录，不会写入游戏目录。");
    for (;;) {
        if (!serve_next_game(root, status)) {
            wait_for_key_press();
            return 1;
        }
    }
}

} // namespace ark::loader

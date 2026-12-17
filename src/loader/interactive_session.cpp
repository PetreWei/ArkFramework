#include "../native_ui.h"
#include "interactive_session.h"
#include "../companion_stop.h"

#include <windows.h>

#include "console.h"
#include "../launcher_status.h"
#include "../runtime_files.h"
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
bool resume_session(const std::filesystem::path& root, launcher::Publisher& status, HANDLE stop) {
    const DWORD pid = running_framework_pid();
    if (!pid) {
        return false;
    }
    status.update(Phase::Connected);
    const auto path = root / L"logs" / L"ArkFramework.log";
    LogTail log(path, pid);
    print_status(ark::ui::attached(), pid);
    print_status(ark::ui::newLogs(), path.c_str());
    const auto ready = framework_object_name(L"Ready", pid);
    for (;;) {
        if (!stop) log.pump();
        Sleep(kLogPumpIntervalMs);
        if (companion::stopped(stop)) return true;
        // Drop the handle between polls so we never keep a departed session alive.
        ScopedHandle event(OpenEventW(SYNCHRONIZE, FALSE, ready.c_str()));
        if (!event.valid() || WaitForSingleObject(event.get(), 0) != WAIT_OBJECT_0) {
            break;
        }
    }
    if (!stop) log.pump();
    print_status(ark::ui::sessionEnded());
    return true;
}

bool framework_files_present(const std::filesystem::path& root) {
    const auto files = runtime::inspect_files(root);
    for (const auto& name : files.missing)
        print_status(ark::ui::missingFile(), utf8_to_wide(name).c_str());
    return files.missing.empty();
}

// Waits for one new game launch and loads it. Returns false on a watcher error that ends
// the session; a failed load only skips that game process.
bool serve_next_game(const std::filesystem::path& root, launcher::Publisher& status, HANDLE stop) {
    const bool running = is_game_running();
    status.update(running ? Phase::RestartRequired : Phase::Waiting);
    if (running) {
        print_status(ark::ui::notReady());
    }
    Target target{};
    LoadReport report;
    PROCESS_INFORMATION unused_test_host{};
    WatchOptions options;
    options.unbounded = true;
    options.stop = stop;
    if (!watch_for_new_process(target, root, options, unused_test_host, report)) {
        if (companion::stopped(stop)) return false;
        status.update(Phase::Failed, report.error);
        print_status(ark::ui::waitError(),
                     utf8_to_wide(report.stage).c_str(), report.error);
        return false;
    }
    if (companion::stopped(stop)) return false;
    status.update(Phase::Loading);
    print_status(ark::ui::found(), target.pid);

    // Both are taken before loading so no early log line or exit is missed.
    LogTail log(root / L"logs" / L"ArkFramework.log", target.pid);
    ScopedHandle process(OpenProcess(SYNCHRONIZE, FALSE, target.pid));
    report = load_framework(target, root, LoadMethod::RemoteThread,
                            GetTickCount64() + kInteractiveLoadTimeoutMs);
    if (!stop) log.pump();
    if (!report.success) {
        status.update(Phase::Failed, report.error);
        print_status(ark::ui::loadFailed(),
                     utf8_to_wide(report.stage).c_str(), report.error);
        return true;
    }
    status.update(Phase::Connected);
    print_status(ark::ui::loaded());
    if (process.valid() && stop) {
        // Managed sessions have no console to mirror. Wait for the game or
        // cancellation without polling the shared log file every 250 ms.
        const HANDLE handles[] = {process.get(), stop};
        if (WaitForMultipleObjects(2, handles, FALSE, INFINITE) == WAIT_OBJECT_0 + 1) {
            return false;
        }
    } else {
        while (process.valid() &&
               WaitForSingleObject(process.get(), kLogPumpIntervalMs) == WAIT_TIMEOUT) {
            if (companion::stopped(stop)) return false;
            log.pump();
        }
        if (!stop) log.pump();
    }
    print_status(ark::ui::gameExit());
    return true;
}

} // namespace

int run_interactive_session(const std::filesystem::path& root, HANDLE stop) {
    if (companion::stopped(stop)) return 0;
    if (stop) {
        // A managed session is headless. Its status lines go to the same log
        // that System already reads; no separate Loader window is needed.
        set_status_log(root / L"logs" / L"ArkFramework.log");
    }
    launcher::Publisher status(root);
    SetConsoleTitleW(ark::ui::title());
    if (resume_session(root, status, stop)) {
        return 0;
    }
    if (!is_elevated()) {
        print_status(ark::ui::elevating());
        DWORD error = ERROR_SUCCESS;
        if (relaunch_elevated(error)) {
            return 0;
        }
        status.update(Phase::Failed, error);
        print_status(ark::ui::denied(), error);
        if (!stop) wait_for_key_press();
        return 1;
    }
    if (!framework_files_present(root)) {
        status.update(Phase::Failed, ERROR_FILE_NOT_FOUND);
        if (!stop) wait_for_key_press();
        return 1;
    }
    print_status(ark::ui::directory(), root.c_str());
    print_status(ark::ui::storage());
    while (!companion::stopped(stop) && serve_next_game(root, status, stop)) {}
    if (companion::stopped(stop)) return 0;
    if (!stop) wait_for_key_press();
    return 1;
}

} // namespace ark::loader

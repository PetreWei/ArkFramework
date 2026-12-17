#include "game_broker.h"

#include "../companion_status.h"
#include "../companion_stop.h"
#include "../launcher_status.h"
#include "../runtime_files.h"
#include "elevation.h"
#include "framework_loader.h"
#include "process_watch.h"
#include "scoped_handle.h"
#include "win32_utils.h"

#include <windows.h>

namespace ark::broker {
namespace {
using launcher::Phase;

constexpr ULONGLONG kLoadTimeoutMs = 120000;

// A concurrently running core is already connected. Wait for its lifetime
// event or for cancellation instead of loading a second copy.
bool wait_for_existing_core(launcher::Publisher& status, HANDLE stop) {
    const DWORD pid = running_framework_pid();
    if (!pid) return false;
    status.update(Phase::Connected);
    const auto ready = framework_object_name(L"Ready", pid);
    while (!companion::stopped(stop)) {
        ScopedHandle event(OpenEventW(SYNCHRONIZE, FALSE, ready.c_str()));
        if (!event.valid() || WaitForSingleObject(event.get(), 0) != WAIT_OBJECT_0) break;
        WaitForSingleObject(stop, 100);
    }
    return true;
}

bool serve_next_game(const std::filesystem::path& root, launcher::Publisher& status,
                     HANDLE stop) {
    status.update(is_game_running() ? Phase::RestartRequired : Phase::Waiting);
    Target target{};
    LoadReport report;
    PROCESS_INFORMATION unused_test_host{};
    WatchOptions options;
    options.unbounded = true;
    options.stop = stop;
    if (!watch_for_new_process(target, root, options, unused_test_host, report)) {
        if (companion::stopped(stop)) return false;
        status.update(Phase::Failed, report.error);
        return false;
    }
    if (companion::stopped(stop)) return false;
    status.update(Phase::Loading);
    ScopedHandle process(OpenProcess(SYNCHRONIZE, FALSE, target.pid));
    report = load_framework(target, root, LoadMethod::RemoteThread,
                            GetTickCount64() + kLoadTimeoutMs);
    if (!report.success) {
        status.update(Phase::Failed, report.error);
        return true;
    }
    status.update(Phase::Connected);
    if (!process.valid()) return true;
    const HANDLE handles[] = {process.get(), stop};
    return WaitForMultipleObjects(2, handles, FALSE, INFINITE) != WAIT_OBJECT_0 + 1;
}

} // namespace

int run_game_broker(const std::filesystem::path& root) {
    const auto stopName = companion::stop_name(root);
    companion::SessionCancellation stop(stopName);
    if (!stop.valid() || companion::stopped(stop.get())) return ERROR_INVALID_HANDLE;
    constexpr auto lockName = L"Local\\ArkFramework.Interactive";
    ScopedHandle lock(CreateMutexW(nullptr, FALSE, lockName));
    const DWORD lockStatus = GetLastError();
    if (!lock.valid()) return lockStatus ? lockStatus : ERROR_GEN_FAILURE;
    if (lockStatus == ERROR_ALREADY_EXISTS) return 0;
    launcher::Publisher status(root);
    if (!is_elevated()) {
        status.update(Phase::Failed, ERROR_ACCESS_DENIED);
        return ERROR_ACCESS_DENIED;
    }
    if (!runtime::inspect_files(root).missing.empty()) {
        status.update(Phase::Failed, ERROR_FILE_NOT_FOUND);
        return ERROR_FILE_NOT_FOUND;
    }
    ScopedHandle marker(CreateEventW(nullptr, TRUE, FALSE, companion::managed_name(root).c_str()));
    const DWORD markerError = GetLastError();
    if (!marker.valid()) {
        status.update(Phase::Failed, markerError);
        return markerError ? markerError : ERROR_GEN_FAILURE;
    }
    if (companion::stopped(stop.get())) return 0;
    if (wait_for_existing_core(status, stop.get())) return 0;
    while (!companion::stopped(stop.get()) && serve_next_game(root, status, stop.get())) {}
    return companion::stopped(stop.get()) ? 0 : ERROR_GEN_FAILURE;
}
} // namespace ark::broker

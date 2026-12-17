#pragma once

#include <windows.h>
#include <optional>

namespace ark::broker {

// Unknown must not authorize either privilege-sensitive role.
std::optional<bool> process_elevation();

// True when the loader's own token is elevated.
bool is_elevated();

// Read-only startup diagnostics. Release the shell result as soon as a
// live phase takes over. No process identifier is exposed to the Web UI.
class StartupReport {
    HANDLE process_{};
    ULONGLONG deadline_{};
public:
    StartupReport() = default;
    StartupReport(const StartupReport&) = delete;
    StartupReport& operator=(const StartupReport&) = delete;
    ~StartupReport() { clear(); }
    void clear() {
        if (process_) CloseHandle(process_);
        process_ = nullptr;
        deadline_ = 0;
    }
    void observe(HANDLE process, ULONGLONG now) {
        clear();
        process_ = process;
        deadline_ = now + 5000;
    }
    bool pending() const { return deadline_ != 0; }
    DWORD poll(ULONGLONG now) {
        if (!pending()) return ERROR_SUCCESS;
        DWORD code = ERROR_SUCCESS;
        if (process_ && WaitForSingleObject(process_, 0) == WAIT_OBJECT_0) {
            if (!GetExitCodeProcess(process_, &code)) code = GetLastError();
        } else if (now < deadline_) {
            return ERROR_SUCCESS;
        } else {
            code = ERROR_TIMEOUT;
        }
        clear();
        return code;
    }
};

// Starts this executable again through the UAC "runas" verb. Returns true when the elevated
// instance was started; otherwise stores the Windows error in `error`.
bool relaunch_elevated(DWORD& error, const wchar_t* arguments = nullptr,
                       StartupReport* diagnostics = nullptr);

} // namespace ark::broker

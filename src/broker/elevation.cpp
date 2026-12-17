#include "elevation.h"

#include <shellapi.h>

#include <string>

#include "scoped_handle.h"
#include "win32_utils.h"

namespace ark::broker {

std::optional<bool> process_elevation() {
    HANDLE raw_token = nullptr;
    if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &raw_token)) {
        return std::nullopt;
    }
    ScopedHandle token(raw_token);
    TOKEN_ELEVATION elevation{};
    DWORD size = 0;
    if (!GetTokenInformation(token.get(), TokenElevation, &elevation, sizeof(elevation), &size) ||
        size != sizeof(elevation)) return std::nullopt;
    return elevation.TokenIsElevated != 0;
}

bool is_elevated() {
    return process_elevation().value_or(false);
}

bool relaunch_elevated(DWORD& error, const wchar_t* arguments, StartupReport* diagnostics) {
    const std::wstring executable = module_path(nullptr);
    SHELLEXECUTEINFOW info{};
    info.cbSize = sizeof(info);
    if (diagnostics) info.fMask = SEE_MASK_NOCLOSEPROCESS;
    info.lpVerb = L"runas";
    info.lpFile = executable.c_str();
    info.lpParameters = arguments;
    info.nShow = SW_SHOWNORMAL;
    if (ShellExecuteExW(&info)) {
        if (diagnostics) diagnostics->observe(info.hProcess, GetTickCount64());
        return true;
    }
    error = GetLastError();
    return false;
}

} // namespace ark::broker

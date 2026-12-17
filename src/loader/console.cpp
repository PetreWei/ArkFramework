#include "../native_ui.h"
#include "console.h"

#include <windows.h>
#include <conio.h>
#include <stdarg.h>
#include <wchar.h>

#include <algorithm>
#include <cstddef>
#include <string>

namespace ark::loader {

namespace {

constexpr int kStatusLineChars = 2048;
std::string to_utf8(const std::wstring& text) {
    const int length = static_cast<int>(text.size());
    const int bytes =
        WideCharToMultiByte(CP_UTF8, 0, text.data(), length, nullptr, 0, nullptr, nullptr);
    std::string utf8(static_cast<size_t>(std::max(bytes, 0)), '\0');
    if (bytes > 0) {
        WideCharToMultiByte(CP_UTF8, 0, text.data(), length, utf8.data(), bytes, nullptr, nullptr);
    }
    return utf8;
}

} // namespace

void write_console(const std::wstring& text) {
    HANDLE output = GetStdHandle(STD_OUTPUT_HANDLE);
    if (output == nullptr || output == INVALID_HANDLE_VALUE) return;
    DWORD mode = 0;
    DWORD written = 0;
    if (GetConsoleMode(output, &mode)) {
        WriteConsoleW(output, text.data(), static_cast<DWORD>(text.size()), &written, nullptr);
        return;
    }
    const std::string utf8 = to_utf8(text);
    WriteFile(output, utf8.data(), static_cast<DWORD>(utf8.size()), &written, nullptr);
}

std::wstring utf8_to_wide(const std::string& text) {
    const int text_length = static_cast<int>(text.size());
    const int count = MultiByteToWideChar(CP_UTF8, 0, text.data(), text_length, nullptr, 0);
    std::wstring wide(static_cast<size_t>(std::max(count, 0)), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, text.data(), text_length, wide.data(), count);
    return wide;
}

void print_status(const wchar_t* format, ...) {
    SYSTEMTIME now{};
    GetLocalTime(&now);
    wchar_t line[kStatusLineChars]{};
    const int prefix = swprintf(line, kStatusLineChars,
        L"[%04u-%02u-%02u %02u:%02u:%02u.%03u][PID %lu]",
        unsigned{now.wYear}, unsigned{now.wMonth}, unsigned{now.wDay}, unsigned{now.wHour},
        unsigned{now.wMinute}, unsigned{now.wSecond}, unsigned{now.wMilliseconds}, GetCurrentProcessId());
    if (prefix < 0) return;
    va_list args;
    va_start(args, format);
    const int length = _vsnwprintf_s(line + prefix, kStatusLineChars - prefix, _TRUNCATE, format, args);
    va_end(args);
    std::wstring text(line);
    if (length < 0) text += L" [truncated]";
    write_console(text + L"\r\n");
}

void wait_for_key_press() {
    HANDLE input = GetStdHandle(STD_INPUT_HANDLE);
    DWORD mode = 0;
    if (!GetConsoleMode(input, &mode)) {
        return;
    }
    print_status(ark::ui::close());
    FlushConsoleInputBuffer(input);
    _getwch();
}

} // namespace ark::loader

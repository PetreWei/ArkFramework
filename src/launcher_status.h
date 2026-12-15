#pragma once
#include "runtime_status.h"

namespace ark::launcher {
// The Web host has read access only. A single aligned word publishes the phase,
// failure flag and last Win32 error together. No paths or log text cross the boundary.
enum class Phase : DWORD { Offline, Starting, Waiting, RestartRequired, Loading, Connected, Failed };
struct Status {
    Phase phase{};
    bool failed{};
    DWORD error{};
};

inline std::wstring key(const std::filesystem::path& root) {
    auto id = runtime::directory_id(root);
    return id.empty() ? id : L"Local\\ArkFramework.Launcher8." + id;
}

class Publisher {
    HANDLE handle_{};
    volatile LONG64* value_{};
    bool failed_{};
    DWORD error_{};
public:
    explicit Publisher(const std::filesystem::path& root) {
        const auto name = key(root);
        if (name.empty()) return;
        handle_ = CreateFileMappingW(INVALID_HANDLE_VALUE, nullptr, PAGE_READWRITE, 0,
                                     sizeof(LONG64), name.c_str());
        if (!handle_ || GetLastError() == ERROR_ALREADY_EXISTS) return;
        value_ = static_cast<volatile LONG64*>(MapViewOfFile(handle_, FILE_MAP_WRITE, 0, 0, sizeof(LONG64)));
        update(Phase::Starting);
    }
    Publisher(const Publisher&) = delete;
    Publisher& operator=(const Publisher&) = delete;
    ~Publisher() {
        if (value_) {
            InterlockedExchange64(value_, 0);
            UnmapViewOfFile(const_cast<LONG64*>(value_));
        }
        if (handle_) CloseHandle(handle_);
    }
    void update(Phase phase, DWORD error = 0) {
        if (!value_) return;
        if (phase == Phase::Failed || phase == Phase::Connected) {
            failed_ = phase == Phase::Failed;
            error_ = failed_ ? error : 0;
        }
        InterlockedExchange64(value_, (static_cast<LONG64>(phase) << 33) |
                                     (static_cast<LONG64>(failed_) << 32) | error_);
    }
};

inline Status read(const std::filesystem::path& root) {
    const auto name = key(root);
    if (name.empty()) return {};
    auto mapping = OpenFileMappingW(FILE_MAP_READ, FALSE, name.c_str());
    if (!mapping) return {};
    auto view = static_cast<const LONG64*>(MapViewOfFile(mapping, FILE_MAP_READ, 0, 0, sizeof(LONG64)));
    CloseHandle(mapping);
    if (!view) return {};
    // Aligned 64-bit reads are atomic on the supported Windows x64 target.
    const auto word = static_cast<uint64_t>(*static_cast<const volatile LONG64*>(view));
    UnmapViewOfFile(view);
    if ((word >> 33) > static_cast<DWORD>(Phase::Failed)) return {};
    return {static_cast<Phase>(word >> 33), !!((word >> 32) & 1), static_cast<DWORD>(word)};
}
} // namespace ark::launcher

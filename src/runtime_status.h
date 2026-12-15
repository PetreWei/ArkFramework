#pragma once
#include <windows.h>
#include <array>
#include <filesystem>
#include <string>
#include <cstdint>

// Fixed local control surface. No paths, arbitrary plugin names or code from the client.
namespace ark::runtime {
inline constexpr std::array names{"workspace.dll", "local_battle.dll", "damage_meter.dll"};
enum State : LONG { Missing, Active, Inactive, Failed, Busy };
enum Action : LONG { Load = 1, Unload, Reload };

struct Snapshot {
    volatile LONG64 tick;
    volatile LONG pid, web, command, result;
    volatile LONG states[names.size()];
};

inline std::wstring directory_id(const std::filesystem::path& root) {
    std::error_code ec;
    auto path = std::filesystem::weakly_canonical(root, ec).wstring();
    if (ec || path.empty()) return {};
    CharLowerBuffW(path.data(), static_cast<DWORD>(path.size()));
    uint64_t hash = 14695981039346656037ULL;
    for (auto ch : path) hash = (hash ^ ch) * 1099511628211ULL;
    return std::to_wstring(hash);
}

class Channel {
    HANDLE mapping_ = nullptr;
    Snapshot* data_ = nullptr;
public:
    Channel(const std::filesystem::path& root, bool owner) {
        const auto suffix = directory_id(root);
        if (suffix.empty()) return;
        const auto key = L"Local\\ArkFramework.Status8." + suffix;
        if (owner) {
            mapping_ = CreateFileMappingW(INVALID_HANDLE_VALUE, nullptr, PAGE_READWRITE, 0,
                                          sizeof(Snapshot), key.c_str());
            if (mapping_ && GetLastError() == ERROR_ALREADY_EXISTS) return;
        } else {
            mapping_ = OpenFileMappingW(FILE_MAP_WRITE, FALSE, key.c_str());
        }
        if (mapping_) data_ = static_cast<Snapshot*>(MapViewOfFile(mapping_, FILE_MAP_WRITE,
                                                                   0, 0, sizeof(Snapshot)));
        if (owner && data_) data_->pid = static_cast<LONG>(GetCurrentProcessId());
    }
    ~Channel() {
        if (data_) UnmapViewOfFile(data_);
        if (mapping_) CloseHandle(mapping_);
    }
    Channel(const Channel&) = delete;
    Channel& operator=(const Channel&) = delete;
    Snapshot* get() const { return data_; }
    bool fresh() const {
        return data_ && data_->pid && data_->tick &&
            GetTickCount64() - static_cast<ULONGLONG>(data_->tick) < 4000;
    }
};
#ifdef ARK_BROWSER_ONLY
inline constexpr bool browser_build = true;
#else
inline constexpr bool browser_build = false;
#endif
inline bool web_mode(const std::filesystem::path& root) {
    return browser_build || GetPrivateProfileIntW(L"ui", L"browser", 0, (root / "workspace.ini").c_str()) == 1;
}
} // namespace ark::runtime

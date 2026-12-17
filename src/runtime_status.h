#pragma once
#include <windows.h>
#include <ark/directory_id.h>
#include <cstddef>
#include <filesystem>
#include <string>
#include <cstdint>

// Fixed local control surface. No paths, arbitrary plugin names or code from the client.
namespace ark::runtime {
// Slot zero is retired. Keep the remaining command IDs stable.
inline constexpr std::size_t slot_count = 128;
enum State : LONG { Missing, Active, Inactive, Failed, Busy };
enum Action : LONG { Load = 1, Unload, Reload };

struct Snapshot {
    volatile LONG64 tick;
    volatile LONG pid, reserved, command, result;
    volatile LONG states[slot_count];
    char names[slot_count][256]; // Immutable after first state publication.
};

static_assert(offsetof(Snapshot, states) == 24);

class Channel {
    HANDLE mapping_ = nullptr;
    Snapshot* data_ = nullptr;
public:
    Channel(const std::filesystem::path& root, bool owner) {
        const auto suffix = directory_id(root);
        if (suffix.empty()) return;
        const auto key = L"Local\\ArkFramework.PluginStatus1." + suffix;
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
} // namespace ark::runtime

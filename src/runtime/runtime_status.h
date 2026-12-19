#pragma once
#include <windows.h>
#include <ark/directory_id.h>
#include <cstddef>
#include <filesystem>
#include <string>
#include <cstdint>
#include <memory>
#include <map>

// Fixed local control surface. No paths, arbitrary plugin names or code from the client.
namespace ark::runtime {
// Slot zero is retired. Keep the remaining command IDs stable.
inline constexpr std::size_t page_size = 128;
inline constexpr std::size_t max_id = (LONG_MAX - 3) / 10;
enum State : LONG { Missing, Active, Inactive, Failed, Busy };
enum Action : LONG { Load = 1, Unload, Reload };

struct Snapshot {
    volatile LONG64 tick;
    volatile LONG pid, count, command, result;
    volatile LONG states[page_size];
    char names[page_size][256]; // Immutable after first state publication.
};

static_assert(offsetof(Snapshot, states) == 24);

class Mapping {
    HANDLE mapping_ = nullptr;
    Snapshot* data_ = nullptr;
public:
    Mapping(const std::wstring& key, bool owner) {
        if (key.empty()) return;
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
    ~Mapping() {
        if (data_) UnmapViewOfFile(data_);
        if (mapping_) CloseHandle(mapping_);
    }
    Mapping(const Mapping&) = delete;
    Mapping& operator=(const Mapping&) = delete;
    Snapshot* get() const { return data_; }
};

class Channel {
    std::wstring key_;
    bool owner_;
    Mapping base_;
    std::map<size_t, std::unique_ptr<Mapping>> pages_;
    static std::wstring key(const std::filesystem::path& root) {
        auto suffix = directory_id(root);
        return suffix.empty() ? std::wstring{} : L"Local\\ArkFramework.PluginStatus2." + suffix;
    }
public:
    Channel(const std::filesystem::path& root, bool owner)
        : key_(key(root)), owner_(owner), base_(key_, owner) {}
    Snapshot* get() const { return base_.get(); }
    Snapshot* page(size_t id) {
        const size_t index = id / page_size;
        if (!index) return get();
        if (!get() || id > max_id) return nullptr;
        auto& mapping = pages_[index];
        if (!mapping) {
            auto name = key_ + L"." + std::to_wstring(get()->pid) + L"." + std::to_wstring(index);
            mapping = std::make_unique<Mapping>(name, owner_);
        }
        auto* page = mapping->get();
        return page && page->pid == get()->pid ? page : nullptr;
    }
    bool fresh() const {
        auto* data_ = get();
        return data_ && data_->pid && data_->tick &&
            GetTickCount64() - static_cast<ULONGLONG>(data_->tick) < 4000;
    }
};
} // namespace ark::runtime

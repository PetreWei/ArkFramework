#pragma once

#include "../loader/scoped_handle.h"
#include <ark/runtime_paths.h>
#include <string>

namespace ark::web {

// The index and metadata are loaded once. Stage documents stay on disk until requested.
class OfflineCatalog {
    std::filesystem::path directory_;
    std::string metadata_;

    std::string read(const std::string& name, DWORD limit) const {
        auto dir = GetFileAttributesW(directory_.c_str());
        if (dir == INVALID_FILE_ATTRIBUTES || !(dir & FILE_ATTRIBUTE_DIRECTORY) ||
            (dir & FILE_ATTRIBUTE_REPARSE_POINT)) return {};
        loader::ScopedHandle file(CreateFileW((directory_ / name).c_str(), GENERIC_READ,
            FILE_SHARE_READ, nullptr, OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, nullptr));
        BY_HANDLE_FILE_INFORMATION info{};
        if (!file.valid() || !GetFileInformationByHandle(file.get(), &info) ||
            (info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT)) ||
            info.nFileSizeHigh || info.nFileSizeLow > limit) return {};
        std::string body(info.nFileSizeLow, '\0');
        DWORD bytes = 0;
        if (!ReadFile(file.get(), body.data(), info.nFileSizeLow, &bytes, nullptr) ||
            bytes != info.nFileSizeLow) return {};
        return body;
    }

public:
    void load(const std::filesystem::path& root, const char* folder = "catalog-v1") {
        directory_ = paths::resources(root).parent_path() / folder;
        metadata_ = read("metadata.json", 8 * 1024 * 1024);
    }

    const std::string& metadata() const { return metadata_; }

    std::string detail(const std::string& id) const {
        if (metadata_.empty() || id.empty() || id.find_first_not_of(
            "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_#-") != std::string::npos) return {};
        return read("stage-" + id + ".json", 1024 * 1024);
    }
};

} // namespace ark::web

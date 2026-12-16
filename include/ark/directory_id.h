#pragma once
#include <windows.h>
#include <filesystem>
#include <cstdint>
#include <string>

namespace ark::runtime {
inline std::wstring directory_id(const std::filesystem::path& root) {
    std::error_code ec;
    auto path = std::filesystem::weakly_canonical(root, ec).wstring();
    if (ec || path.empty()) return {};
    CharLowerBuffW(path.data(), static_cast<DWORD>(path.size()));
    uint64_t hash = 14695981039346656037ULL;
    for (auto ch : path) hash = (hash ^ ch) * 1099511628211ULL;
    return std::to_wstring(hash);
}

}

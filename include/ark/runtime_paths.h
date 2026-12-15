#pragma once
#include <filesystem>

namespace ark::paths {
// Flat development builds and existing user files remain usable in place.
inline std::filesystem::path file(const std::filesystem::path& root, const char* folder,
                                  const std::filesystem::path& name) {
    const auto dir = root / folder;
    std::error_code ec;
    if (!std::filesystem::is_directory(dir, ec)) return root / name;
    if (std::filesystem::exists(dir / name, ec) || ec) return dir / name;
    return std::filesystem::is_regular_file(root / name, ec) ? root / name : dir / name;
}
inline auto resources(const std::filesystem::path& root) {
    return file(root, "data", "resource-index.tsv");
}
inline auto config(const std::filesystem::path& root, const std::filesystem::path& name) {
    return file(root, "config", name);
}
} // namespace ark::paths

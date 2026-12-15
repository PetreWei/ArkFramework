#pragma once
#include <windows.h>
#include <filesystem>
#include <fstream>
#include <algorithm>
#include <array>

namespace ark::layout {
namespace fs = std::filesystem;
inline bool linked(const fs::path& p) {
    auto attrs = GetFileAttributesW(p.c_str());
    return attrs == INVALID_FILE_ATTRIBUTES || (attrs & FILE_ATTRIBUTE_REPARSE_POINT);
}
inline bool identical(const fs::path& a, const fs::path& b) {
    if (fs::file_size(a) != fs::file_size(b)) return false;
    std::ifstream x(a, std::ios::binary), y(b, std::ios::binary);
    std::array<char, 16384> left, right;
    if (!x || !y) return false;
    do {
        x.read(left.data(), left.size());
        y.read(right.data(), right.size());
        if (x.gcount()!=y.gcount() || !std::equal(left.begin(),left.begin()+x.gcount(),right.begin()))
            return false;
    } while (x && y);
    return x.eof() && y.eof() && !x.bad() && !y.bad();
}

// Opt-in only for the original developer checkout. The caller excludes live owners.
// Never follow arbitrary junctions or replace an existing configuration.
inline bool consolidate(const fs::path& base) {
    const auto tools = base / ".tools";
    const auto marker = tools / "consolidate-runtime";
    const auto root = base / "runtime";
    const auto old = base / "package/ArkFramework-Web/runtime";
    const auto backup = tools / "runtime-8.2-link";
    if (!fs::is_regular_file(marker) || linked(tools) || linked(marker) ||
        linked(base/"package") || linked(old.parent_path()) || linked(old)) return false;
    if (!fs::exists(root) && fs::exists(backup) && fs::equivalent(backup,old))
        fs::rename(backup,root); // interrupted between the two renames
    if (!linked(root) || !fs::equivalent(root,old) || fs::exists(backup)) return false;
    const auto stage = tools / ("runtime-stage-" + std::to_string(GetTickCount64()));
    if (!fs::create_directory(stage)) return false;
    for (fs::recursive_directory_iterator it(old), end; it!=end; ++it) {
        const auto& source = it->path();
        if (linked(source)) return false;
        auto relative = source.lexically_relative(old);
        if (relative == "cache") { it.disable_recursion_pending(); continue; }
        if (relative == "native-battle-command.txt" ||
            relative.generic_string().starts_with("web-editor-") || relative == "web-editor.lock") continue;
        if (relative == "web-draft.json") relative = "config/web-draft.json";
        if (relative == "native-battle.log") relative = "logs/native-battle.log";
        auto dest = stage / relative;
        if (it->is_directory()) { fs::create_directories(dest); continue; }
        if (!it->is_regular_file()) return false;
        fs::create_directories(dest.parent_path());
        if (!fs::exists(dest)) fs::copy_file(source,dest);
        if (!identical(source,dest)) return false;
    }
    fs::create_directory(stage/"cache");
    if (!fs::is_regular_file(stage/"ArkFramework.dll") || !fs::is_regular_file(stage/"ArkBootstrap.dll"))
        return false;
    fs::rename(root,backup);
    try { fs::rename(stage,root); }
    catch (...) { fs::rename(backup,root); throw; }
    std::error_code ec;
    fs::remove(marker,ec);
    return true;
}
} // namespace ark::layout

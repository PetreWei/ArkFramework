#include <ark/runtime_paths.h>
#include "resource_catalog.h"

#include <algorithm>
#include <charconv>
#include <cstring>
#include <fstream>
#include <string_view>

namespace ark::resources {
namespace {
using Entry = ArkResourceEntryV1;
using Entries = std::vector<Entry>;
namespace fs = std::filesystem;

bool lookup(const Entries& entries, const char* id, Entry* result) {
    if (!id || !result) return false;
    auto it = std::lower_bound(entries.begin(), entries.end(), id,
                               [](const Entry& entry, const char* key) {
                                   return std::strcmp(entry.id, key) < 0;
                               });
    if (it == entries.end() || std::strcmp(it->id, id)) return false;
    *result = *it;
    return true;
}

bool get(const Entries& entries, uint32_t i, Entry* result) {
    if (!result || i >= entries.size()) return false;
    *result = entries[i];
    return true;
}

bool pop(std::string_view& line, std::string_view& part) {
    auto pos = line.find('\t');
    if (pos == line.npos) return false;
    part = line.substr(0, pos);
    line.remove_prefix(pos + 1);
    return true;
}

template <size_t N>
bool field(std::string_view& line, char (&dest)[N]) {
    std::string_view part;
    if (!pop(line, part) || part.size() >= N) return false;
    std::memcpy(dest, part.data(), part.size());
    return true;
}

bool count(std::string_view field, size_t& n) {
    auto end = field.data() + field.size();
    auto [ptr, ec] = std::from_chars(field.data(), end, n);
    return ec == std::errc{} && ptr == end && n && n <= 32768;
}

fs::path find_avatars(fs::path root) {
    for (int i = 0; i < 6; ++i) {
        std::error_code error;
        auto path = root / "ArknightsGameResource" / "avatar";
        if (fs::is_directory(path, error)) return path;
        if (!root.has_parent_path() || root == root.root_path()) break;
        root = root.parent_path();
    }
    return {};
}
} // namespace

ResourceCatalog::ResourceCatalog() {
    service_.context = this;
    service_.stage = [](void* p, const char* id, Entry* out) {
        return lookup(static_cast<ResourceCatalog*>(p)->stages_, id, out);
    };
    service_.character = [](void* p, const char* id, Entry* out) {
        return lookup(static_cast<ResourceCatalog*>(p)->characters_, id, out);
    };
    service_.stage_at = [](void* p, uint32_t i, Entry* out) {
        return get(static_cast<ResourceCatalog*>(p)->stages_, i, out);
    };
    service_.character_at = [](void* p, uint32_t i, Entry* out) {
        return get(static_cast<ResourceCatalog*>(p)->characters_, i, out);
    };
    service_.avatar = [](void* p, const char* id, void* dest, size_t size) -> size_t {
        try {
            return static_cast<ResourceCatalog*>(p)->avatar(id, dest, size);
        } catch (...) {
            return 0;
        }
    };
}

bool ResourceCatalog::load(const fs::path& root) noexcept {
    try {
        auto file = ark::paths::resources(root);
        std::error_code error;
        if (fs::file_size(file, error) > 8 * 1024 * 1024 || error) return false;
        std::ifstream input(file);
        std::string line;
        if (!std::getline(input, line)) return false;
        std::string_view header(line), version, total;
        size_t ns, nc;
        if (!pop(header, version) || version != "ark-resources-v1" || !pop(header, total) ||
            !count(total, ns) || !count(header, nc)) return false;
        Entries stages, characters;
        stages.reserve(ns);
        characters.reserve(nc);
        while (std::getline(input, line)) {
            std::string_view row(line), kind;
            Entry entry{};
            if (row.find('\0') != row.npos || !pop(row, kind) || (kind != "S" && kind != "C") ||
                !field(row, entry.id) || !entry.id[0] || !field(row, entry.name) ||
                !field(row, entry.code) || !field(row, entry.category) ||
                row.size() != 1 || row[0] < '0' || row[0] > '6') return false;
            entry.rarity = row[0] - '0';
            auto& list = kind == "S" ? stages : characters;
            if (list.size() >= (kind == "S" ? ns : nc) ||
                (!list.empty() && std::strcmp(list.back().id, entry.id) >= 0)) return false;
            list.push_back(entry);
        }
        if (!input.eof() || input.bad() || stages.size() != ns || characters.size() != nc)
            return false;
        auto avatars = find_avatars(fs::absolute(root));
        avatars_.swap(avatars);
        stages_.swap(stages);
        characters_.swap(characters);
        service_.stage_count = static_cast<uint32_t>(ns);
        service_.character_count = static_cast<uint32_t>(nc);
        cache_.clear();
        return true;
    } catch (...) {
        return false;
    }
}

size_t ResourceCatalog::avatar(const char* id, void* buffer, size_t capacity) {
    Entry entry;
    if (avatars_.empty() || !lookup(characters_, id, &entry)) return 0;
    std::string_view key(entry.id);
    if (!key.starts_with("char_") ||
        key.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_") != key.npos)
        return 0;
    std::lock_guard guard(mutex_);
    auto it = std::find_if(cache_.begin(), cache_.end(), [&](const Avatar& a) { return a.id == key; });
    if (it != cache_.end()) {
        cache_.splice(cache_.begin(), cache_, it);
    } else {
        auto path = avatars_ / (std::string(key) + ".png");
        // Some alternate forms only ship the promoted portrait.
        std::error_code missing;
        if (!fs::exists(path, missing) && !missing)
            path = avatars_ / (std::string(key) + "_2.png");
        std::error_code error;
        auto bytes = fs::file_size(path, error);
        if (error || bytes < 24 || bytes > 512 * 1024) return 0;
        std::ifstream file(path, std::ios::binary);
        std::vector<char> png(static_cast<size_t>(bytes));
        if (!file.read(png.data(), static_cast<std::streamsize>(bytes)) ||
            std::memcmp(png.data(), "\x89PNG\r\n\x1a\n", 8)) return 0;
        cache_.push_front({std::string(key), std::move(png)});
        if (cache_.size() > 24) cache_.pop_back();
    }
    const auto& bytes = cache_.front().png;
    if (buffer && capacity >= bytes.size()) std::memcpy(buffer, bytes.data(), bytes.size());
    return bytes.size();
}

} // namespace ark::resources

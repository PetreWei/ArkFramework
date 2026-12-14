#pragma once

#include <array>
#include <charconv>
#include <filesystem>
#include <fstream>
#include <string>
#include <string_view>
#include <vector>

namespace ark::workspace {

// Keep the index in a single buffer. Rows store offsets, never pointers into
// a plugin DLL or another module. No file or network IO on the render thread.
struct WaveIndex {
    struct Stage {
        std::string id, code, label;
        size_t first;
        int rows = 0;
        int total = 0;
        bool branches = false;
        bool conditional = false;
        std::string level{};
    };

    using Row = std::array<size_t, 9>;
    std::string data;
    std::vector<Stage> stages;
    std::vector<Row> rows;

    const char* cell(const Row& row, int i) const { return data.c_str() + row[i]; }

    static std::string normalize(std::string key) {
        for (char& c : key) {
            if (c == '\\') {
                c = '/';
            }
            if (c >= 'A' && c <= 'Z') {
                c += 'a' - 'A';
            }
        }
        if (key.ends_with(".json")) {
            key.resize(key.size() - 5);
        }
        return key;
    }

    // Level files can be shared by different difficulties. Never silently
    // promote a partial match or a shared filename to an exact stage ID.
    std::vector<int> find_stage(const std::string& id) const {
        const auto key = normalize(id);
        if (key.empty()) {
            return {};
        }
        std::vector<int> exact, levels;
        const bool basename = key.find('/') == std::string::npos;
        for (int i = 0; i < static_cast<int>(stages.size()); ++i) {
            auto& s = stages[i];
            if (normalize(s.id) == key) {
                exact.push_back(i);
            }
            std::string_view level = s.level;
            if (basename) {
                level.remove_prefix(level.rfind('/') + 1);
            }
            if (level == key) {
                levels.push_back(i);
            }
        }
        return exact.empty() ? levels : exact;
    }

    static int number(std::string_view s) {
        int value = 0;
        auto end = s.data() + s.size();
        auto [p, error] = std::from_chars(s.data(), end, value);
        return error == std::errc{} && p == end ? value : -1;
    }

    bool load(const std::filesystem::path& path) {
        std::ifstream file(path, std::ios::binary | std::ios::ate);
        if (!file) {
            return false;
        }
        const auto n = file.tellg();
        if (n <= 0 || n > 32 * 1024 * 1024) {
            return false;
        }
        std::string content(static_cast<size_t>(n), 0);
        return file.seekg(0).read(content.data(), n) && parse(std::move(content));
    }

    bool parse(std::string content) {
        constexpr std::string_view header = "ARK_WAVES_1\n";
        const bool v2 = content.starts_with("ARK_WAVES_2\n");
        if ((!v2 && !content.starts_with(header)) ||
            content.find_first_of("\r\0", 0, 2) != std::string::npos) {
            return false;
        }
        WaveIndex next;
        next.data = std::move(content);
        auto& buf = next.data;
        size_t pos = header.size();
        while (pos < buf.size()) {
            size_t end = buf.find('\n', pos);
            if (end == std::string::npos || end - pos > 4096 || end - pos < 3 ||
                buf[pos + 1] != '\t') {
                return false;
            }
            buf[end] = 0;
            Row r{};
            int fields = 0;
            for (size_t j = pos + 1; j < end; ++j) {
                if (buf[j] != '\t') {
                    continue;
                }
                if (fields == 9 || j + 1 == end || buf[j + 1] == '\t') {
                    return false;
                }
                buf[j] = 0;
                r[fields++] = j + 1;
            }
            auto col = [&](int i) {
                return next.cell(r, i);
            };
            if (buf[pos] == 'S' && fields == (v2 ? 6 : 5)) {
                if (next.stages.size() >= 20000 ||
                    (!next.stages.empty() && !next.stages.back().rows)) {
                    return false;
                }
                Stage stage{col(0), col(1),
                            std::string(col(1)) + "   " + col(2) + "   /   " + col(3),
                            next.rows.size()};
                stage.branches = number(col(4)) == 1;
                if (v2) {
                    stage.level = normalize(col(5));
                }
                next.stages.push_back(std::move(stage));
            } else if (buf[pos] == 'A' && fields == 9 && !next.stages.empty()) {
                int count = number(col(3));
                if (count < 1 || count > 10000 || next.rows.size() >= 500000) {
                    return false;
                }
                auto& stage = next.stages.back();
                if (stage.rows >= 10000) {
                    return false;
                }
                stage.total += count;
                stage.conditional |= number(col(8)) == 1;
                ++stage.rows;
                next.rows.push_back(r);
            } else {
                return false;
            }
            pos = end + 1;
        }
        if (next.stages.empty() || !next.stages.back().rows) {
            return false;
        }
        *this = std::move(next);
        return true;
    }
};
} // namespace ark::workspace

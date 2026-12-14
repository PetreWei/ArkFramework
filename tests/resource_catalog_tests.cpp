#include "../plugins/workspace/resource_catalog.h"

#include <chrono>
#include <cstdio>
#include <cstring>
#include <fstream>

namespace fs = std::filesystem;
#define CHECK(expr) do { if (!(expr)) { std::fprintf(stderr, "%d: %s\n", __LINE__, #expr); return 1; } } while (0)

int main(int argc, char** argv) {
    ark::workspace::ResourceCatalog catalog;
    auto s = catalog.service();
    auto ctx = s->context;
    ArkResourceEntryV1 result{};
    CHECK(!s->stage(ctx, "main_00-01", &result));
    CHECK(!s->stage_at(ctx, 0, &result));
    if (argc == 2) {
        CHECK(catalog.load(argv[1]));
        CHECK(s->stage(ctx, "main_00-01", &result));
        CHECK(std::strcmp(result.code, "0-1") == 0);
        CHECK(s->character(ctx, "char_286_cast3", &result));
        CHECK(std::strcmp(result.name, "Castle-3") == 0);
        auto bytes = s->avatar(ctx, result.id, nullptr, 0);
        CHECK(bytes > 24);
        std::printf("%u stages / %u operators / Castle-3 PNG %zu bytes\n",
                    s->stage_count, s->character_count, bytes);
        return 0;
    }

    struct Fixture {
        fs::path root;
        ~Fixture() {
            std::error_code ignored;
            fs::remove_all(root, ignored);
        }
    };
    auto dir = fs::temp_directory_path() /
               ("ark-resource-" + std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()));
    CHECK(fs::create_directory(dir));
    Fixture fixture{dir};
    auto index = dir / "resource-index.tsv";
    auto avatars = dir / "ArknightsGameResource/avatar";
    fs::create_directories(avatars);
    auto image = avatars / "char_test.png";
    CHECK(!catalog.load(dir));
    std::ofstream(index) << "ark-resources-v1\t1\t1\nS\tmain\tTest\t0-1\tMAIN\t0\n"
                            "C\tchar_test\tTest unit\tT1\tMEDIC\t2\n";
    CHECK(catalog.load(dir));
    CHECK(s->stage_count == 1 && s->character_count == 1);
    CHECK(s->stage_at(ctx, 0, &result) && std::strcmp(result.id, "main") == 0);
    CHECK(!s->character_at(ctx, 1, &result));
    CHECK(!s->stage(ctx, nullptr, &result));
    CHECK(!s->character(ctx, "char_test", nullptr));
    CHECK(s->character_at(ctx, 0, &result) && result.rarity == 2);
    CHECK(!s->avatar(ctx, "../x", nullptr, 0));
    CHECK(!s->avatar(ctx, result.id, nullptr, 0));
    std::ofstream(avatars / "char_test_2.png", std::ios::binary) << "\x89PNG\r\n\x1a\n" << std::string(16, 'z');
    CHECK(s->avatar(ctx, result.id, nullptr, 0) == 24);
    CHECK(catalog.load(dir));
    std::ofstream(image, std::ios::binary) << std::string(24, 'z');
    CHECK(!s->avatar(ctx, result.id, nullptr, 0));
    std::ofstream(image, std::ios::binary) << "\x89PNG\r\n\x1a\n" << std::string(16, 'z');
    char buf[24]{};
    CHECK(s->avatar(ctx, result.id, buf, 23) == 24 && buf[0] == 0);
    fs::remove(image);
    CHECK(s->avatar(ctx, result.id, buf, 24) == 24 && buf[1] == 'P');
    std::ofstream(index) << "ark-resources-v1\t2\t1\nS\tmain\tTest\t0-1\tMAIN\t0\n";
    CHECK(!catalog.load(dir));
    CHECK(s->stage(ctx, "main", &result));
    std::ofstream(index) << "ark-resources-v1\t2\t1\nS\tx\tX\tX\tX\t0\nS\tx\tY\tY\tY\t0\n"
                            "C\tchar_test\tTest unit\tT1\tMEDIC\t2\n";
    CHECK(!catalog.load(dir));
    std::puts("Catalog snapshots, caller buffers and avatar cache passed");
}

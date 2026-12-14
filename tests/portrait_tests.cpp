#include "../plugins/workspace/resource_browser.h"
#include <fstream>
#include <iterator>
#include <algorithm>
#include <filesystem>
int main(int argc, char** argv) {
    ark::workspace::Portrait portrait;
    std::vector<unsigned char> data(256, 0);
    if (portrait.decode(data)) return 1;
    if (argc == 2) {
        std::ifstream input(std::filesystem::path(argv[1]), std::ios::binary);
        data.assign(std::istreambuf_iterator<char>(input), {});
        if (!portrait.decode(data)) return 2;
        if (std::none_of(portrait.rgba.begin(), portrait.rgba.end(),
                         [](unsigned color) { return color >> 24; })) return 3;
    }
}

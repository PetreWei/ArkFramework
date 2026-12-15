#include <iostream>

#include "host.h"

int main(int argc, char** argv) {
    if (argc < 2 || argc > 3) {
        return 1;
    }
    if (argc == 3 && std::string_view(argv[2]).starts_with("single-")) {
        std::string id(argv[2]);
        auto event = L"Local\\ArkFramework.Test." + std::wstring(id.begin(), id.end());
        return ark::web::serve_single(argv[1], [](const std::string& url) {
            std::cout << url << std::endl;
            return true;
        }, event.c_str());
    }
    return ark::web::serve(
        argv[1],
        [](const std::string& url) {
            std::cout << url << std::endl;
            return true;
        },
        argc == 3 ? 180 : 10);
}

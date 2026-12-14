#include <iostream>

#include "host.h"

int main(int argc, char** argv) {
    if (argc < 2 || argc > 3) {
        return 1;
    }
    return ark::web::serve(
        argv[1],
        [](const std::string& url) {
            std::cout << url << std::endl;
            return true;
        },
        argc == 3 ? 180 : 10);
}

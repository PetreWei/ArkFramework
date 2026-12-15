#include <iostream>
#include <cstdlib>

#include "host.h"
#include "../src/launcher_status.h"

int main(int argc, char** argv) {
    if (argc < 2 || argc > 3) {
        return 1;
    }
    if (argc == 3 && std::string_view(argv[2]) == "status-fixture") {
        using ark::launcher::Phase;
        ark::launcher::Publisher status(argv[1]);
        std::cout << "ready" << std::endl;
        for (std::string step; std::getline(std::cin, step);) {
            if (step == "wait") status.update(Phase::Waiting);
            else if (step == "restart") status.update(Phase::RestartRequired);
            else if (step == "load") status.update(Phase::Loading);
            else if (step == "error") status.update(Phase::Failed, ERROR_ACCESS_DENIED);
            else if (step == "connect") status.update(Phase::Connected);
            else return 1;
            std::cout << "ok" << std::endl;
        }
        return 0;
    }
    if (argc == 3 && std::string_view(argv[2]).starts_with("single-")) {
        std::string id(argv[2]);
        auto event = L"Local\\ArkFramework.Test." + std::wstring(id.begin(), id.end());
        return ark::web::serve_single(argv[1], [](const std::string& url) {
            std::cout << url << std::endl;
            return true;
        }, event.c_str(), [](bool start) {
            // No Web request or activation may dispatch a native launch.
            if (start) return ark::web::LauncherState::Failed;
            return ark::web::LauncherState::Ready;
        }, [] { return std::getenv("ARK_TEST_ACCEPT_UPDATE") != nullptr; });
    }
    return ark::web::serve(
        argv[1],
        [](const std::string& url) {
            std::cout << url << std::endl;
            return true;
        },
        argc == 3 ? 180 : 10);
}

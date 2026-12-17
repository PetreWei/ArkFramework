#include <iostream>
#include <cstdlib>

#include "host.h"
#include "game_window.h"
#include "../src/launcher_status.h"
#include "../src/companion_stop.h"
#include "../src/loader/scoped_handle.h"

int main(int argc, char** argv) {
    if (argc < 2 || argc > 3) {
        return 1;
    }
    if (argc == 3 && std::string_view(argv[2]) == "cancel-fixture") {
        using namespace ark::companion;
        using ark::launcher::Phase;
        const std::filesystem::path root(argv[1]);
        StopSignal signal(root);
        ark::launcher::Publisher status(root);
        status.update(Phase::Waiting);
        if (!signal.prepare() || waiting(root) || signal.cancel_wait()) return 2;
        {
            ark::loader::ScopedHandle marker(CreateEventW(nullptr, TRUE, FALSE, managed_name(root).c_str()));
            if (!marker.valid() || !managed(root) || !waiting(root)) return 3;
            for (auto phase : {Phase::Loading, Phase::Connected, Phase::Failed, Phase::Starting}) {
                status.update(phase);
                if (waiting(root) || signal.cancel_wait()) return 4;
            }
            for (auto phase : {Phase::Waiting, Phase::RestartRequired}) {
                status.update(phase);
                if (!signal.prepare()) return 5;
                ark::loader::ScopedHandle observer(OpenEventW(SYNCHRONIZE, FALSE, stop_name(root).c_str()));
                if (!observer.valid() || stopped(observer.get()) || !signal.cancel_wait()) return 6;
                if (!stopped(observer.get()) || signal.prepare()) return 7;
            }
        }
        return signal.prepare() && !waiting(root) && !signal.cancel_wait() ? 0 : 8;
    }
    if (argc == 3 && std::string_view(argv[2]) == "stop-fixture") {
        const auto name = ark::companion::stop_name(argv[1]);
        ark::loader::ScopedHandle stop(OpenEventW(SYNCHRONIZE, FALSE, name.c_str()));
        if (!stop.valid() || ark::companion::stopped(stop.get())) return 2;
        std::cout << "waiting" << std::endl;
        return WaitForSingleObject(stop.get(), 20000) == WAIT_OBJECT_0 ? 0 : 3;
    }
    if (argc == 3 && std::string_view(argv[2]) == "window-fixture") {
        ark::runtime::Channel channel(argv[1], true);
        auto* status = channel.get();
        if (!status) return 2;
        WNDCLASSW wc{};
        wc.hInstance = GetModuleHandleW(nullptr);
        wc.lpfnWndProc = DefWindowProcW;
        wc.lpszClassName = L"UnityWndClass";
        if (!RegisterClassW(&wc)) return 3;
        HWND w = CreateWindowExW(WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, wc.lpszClassName,
            L"Window state test", WS_POPUP, -32000, -32000, 1, 1, nullptr, nullptr, wc.hInstance, nullptr);
        if (!w) return 4;
        status->tick = GetTickCount64();
        status->states[1] = ark::runtime::Active;
        ShowWindow(w, SW_SHOWMINNOACTIVE);
        bool ok = ark::web::runtime_window_minimized(argv[1]);
        status->states[1] = ark::runtime::Inactive;
        ok = ok && !ark::web::runtime_window_minimized(argv[1]);
        status->states[1] = ark::runtime::Active;
        ShowWindow(w, SW_SHOWNOACTIVATE);
        ok = ok && !ark::web::runtime_window_minimized(argv[1]);
        DestroyWindow(w);
        return ok ? 0 : 5;
    }
    if (argc == 3 && std::string_view(argv[2]) == "status-fixture") {
        using ark::launcher::Phase;
        ark::launcher::Publisher status(argv[1]);
        ark::loader::ScopedHandle marker(CreateEventW(nullptr, TRUE, FALSE,
            ark::companion::managed_name(argv[1]).c_str()));
        if (!marker.valid()) return 2;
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
        }, event.c_str(), [](ark::web::CompanionAction action) {
            // No Web request or activation may dispatch a native launch.
            if (action != ark::web::CompanionAction::Inspect) return ark::web::LauncherState::Failed;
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

#include <iostream>
#include <cstdlib>
#include <fstream>
#include <memory>
#include <string>

#include "host.h"
#include "game_window.h"
#include "status_broker.h"
#include "connection_broker.h"
#include "../src/launcher_status.h"
#include "../src/companion_stop.h"
#include "../src/loader/console.h"
#include "../src/loader/scoped_handle.h"

int main(int argc, char** argv) {
    if (argc == 3 && std::string_view(argv[2]) == "reminder-fixture") {
        using State = ark::web::LauncherState;
        ark::web::ConnectionReminder reminder;
        if (reminder.observe(State::GameOpen) || reminder.observe(State::Ready)) return 1;
        if (!reminder.observe({State::GameOpen, 42})) return 2;
        for (auto state : {State::GameOpen, State::Waiting, State::Running, State::Connected,
                           State::Failed, State::RestartRequired, State::Missing, State::GameOpen}) {
            if (reminder.observe({state, 42})) return 3;
        }
        if (!reminder.observe({State::GameOpen, 43})) return 4;
        if (reminder.observe(State::Ready) || !reminder.observe({State::GameOpen, 43})) return 5;
        return 0;
    }
    if (argc == 3 && std::string_view(argv[2]) == "broker-fixture") {
        using Phase = ark::launcher::Phase;
        using State = ark::web::LauncherState;
        ark::web::StatusBroker broker(argv[1]);
        if (broker.snapshot().lastFailure.observedAtMs) return 1;
        {
            ark::launcher::Publisher publisher(argv[1]);
            publisher.update(Phase::Failed, ERROR_ACCESS_DENIED);
            const auto first = broker.publish(State::SessionFailed).lastFailure;
            if (!first.observedAtMs || first.code != ERROR_ACCESS_DENIED) return 2;
            publisher.update(Phase::RestartRequired);
            if (broker.snapshot().lastFailure.observedAtMs != first.observedAtMs) return 3;
            publisher.update(Phase::Failed, ERROR_TIMEOUT);
            if (broker.snapshot().lastFailure.code != ERROR_TIMEOUT) return 4;
        }
        const auto closed = broker.publish(State::Ready);
        if (closed.state() != State::Ready || closed.session.failed || closed.session.error ||
            closed.lastFailure.code != ERROR_TIMEOUT || closed.managedWait()) return 5;
        if (ark::web::StatusBroker(argv[1]).snapshot().lastFailure.observedAtMs) return 6;
        ark::web::ConnectionBroker connections(broker);
        if (!connections.enqueue() || connections.enqueue() || !connections.pending() ||
            !connections.claim() || connections.claim() || !connections.dispatching() ||
            connections.enqueue()) return 10;
        broker.publish(State::Failed, ERROR_ACCESS_DENIED, true);
        connections.complete();
        if (connections.pending()) return 13;
        const auto hostFailure = broker.snapshot().lastFailure;
        if (!hostFailure.observedAtMs || hostFailure.code != ERROR_ACCESS_DENIED) return 8;
        if (broker.publish(State::Ready).lastFailure.observedAtMs != hostFailure.observedAtMs) return 9;
        if (!connections.enqueue() || !connections.claim()) return 11;
        broker.publish(State::Connected, 0, true);
        connections.complete();
        if (broker.snapshot().lastFailure.observedAtMs) return 7;
        broker.publish(State::Ready);
        if (!connections.enqueue()) return 11;
        connections.close();
        connections.complete();
        if (connections.claim() || connections.enqueue() || connections.pending()) return 12;
        return 0;
    }
    if (argc < 2 || argc > 3) {
        return 1;
    }
    if (argc == 3 && std::string_view(argv[2]) == "cancel-fixture") {
        using namespace ark::companion;
        using ark::launcher::Phase;
        const std::filesystem::path root(argv[1]);
        ark::web::StatusBroker broker(root);
        broker.publish(ark::web::LauncherState::Ready);
        StopSignal signal(root);
        ark::launcher::Publisher status(root);
        status.update(Phase::Waiting);
        const auto standalone = broker.snapshot();
        if (standalone.state() != ark::web::LauncherState::Waiting || standalone.managedWait()) return 9;
        if (!signal.prepare() || waiting(root) || signal.cancel_wait()) return 2;
        {
            ark::loader::ScopedHandle marker(CreateEventW(nullptr, TRUE, FALSE, managed_name(root).c_str()));
            if (!marker.valid() || !managed(root) || !waiting(root)) return 3;
            for (auto phase : {Phase::Loading, Phase::Connected, Phase::Failed, Phase::Starting}) {
                status.update(phase);
                if (broker.snapshot().managedWait() || waiting(root) || signal.cancel_wait()) return 4;
            }
            for (auto phase : {Phase::Waiting, Phase::RestartRequired}) {
                status.update(phase);
                if (!broker.snapshot().managedWait() || !signal.prepare()) return 5;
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
    if (argc == 3 && std::string_view(argv[2]) == "connect-fixture") {
        using State = ark::web::LauncherState;
        auto attempts = std::make_shared<int>(0);
        auto state = std::make_shared<State>(State::Ready);
        const auto event = L"Local\\ArkFramework.Test.Connect." +
            std::to_wstring(GetCurrentProcessId());
        return ark::web::serve_single(argv[1], [](const std::string& url) {
            std::cout << url << std::endl;
            return true;
        }, event.c_str(), [attempts, state](ark::web::CompanionAction action) {
            if (action == ark::web::CompanionAction::Inspect) return ark::web::Observation{*state};
            if ((*attempts)++ == 0) {
                Sleep(500);
                *state = State::GameOpen;
                return ark::web::Observation{State::Failed, 0, ERROR_ACCESS_DENIED};
            }
            *state = State::Connected;
            return ark::web::Observation{*state};
        });
    }
    if (argc == 3 && std::string_view(argv[2]).starts_with("single-")) {
        std::string id(argv[2]);
        auto event = L"Local\\ArkFramework.Test." + std::wstring(id.begin(), id.end());
        return ark::web::serve_single(argv[1], [](const std::string& url) {
            std::cout << url << std::endl;
            return true;
        }, event.c_str(), [](ark::web::CompanionAction action) {
            // The single-instance fixture serves status only and rejects Enable.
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

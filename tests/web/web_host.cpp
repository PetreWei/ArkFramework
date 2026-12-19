#include <iostream>
#include <windows.h>
#include <psapi.h>
#include <ark/workspace_pipe.h>
#include <cstdlib>
#include <fstream>
#include <memory>
#include <string>

#include "host.h"
#include "../../src/runtime/game_window.h"
#include "connection_status.h"
#include "connection_request_queue.h"
#include "tray.h"
#include "../../src/runtime/broker_status.h"
#include "../../src/runtime/connection_lifetime.h"
#include "../../src/broker/elevation.h"
#include "../../src/broker/scoped_handle.h"

int main(int argc, char** argv) {
    // Read counters from the listener under test using query-only access.
    if (argc == 3 && std::string_view(argv[1]) == "--usage") {
        const DWORD pid = std::strtoul(argv[2], nullptr, 10);
        ark::broker::ScopedHandle process(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid));
        PROCESS_MEMORY_COUNTERS memory{};
        FILETIME start{}, end{}, kernel{}, user{};
        if (!process.valid() || !GetProcessMemoryInfo(process.get(), &memory, sizeof(memory)) ||
            !GetProcessTimes(process.get(), &start, &end, &kernel, &user)) return 1;
        const auto ticks = [](FILETIME t) {
            return (static_cast<ULONGLONG>(t.dwHighDateTime) << 32) | t.dwLowDateTime;
        };
        std::cout << '[' << memory.WorkingSetSize << ',' << ticks(kernel) + ticks(user) << ']';
        return 0;
    }
    if (argc == 2 && std::string_view(argv[1]) == "exit-denied") return ERROR_ACCESS_DENIED;
    if (argc == 3 && std::string_view(argv[2]) == "pipe-fixture") {
        const std::filesystem::path root(argv[1]);
        if (!std::filesystem::exists(root / "mock-only")) return 1;
        ark::ipc::Server server;
        if (!server.open(ark::ipc::endpoint(root))) return 2;
        std::cout << "ready" << std::endl;
        for (auto end = GetTickCount64() + 90000; GetTickCount64() < end; Sleep(1)) {
            server.poll([](std::string_view message) {
                std::cout << message << std::endl;
                std::string reply;
                if (!std::getline(std::cin, reply)) std::exit(0);
                return reply;
            });
        }
        return 3;
    }
    if (argc == 3 && std::string_view(argv[2]) == "exit-fixture") {
        STARTUPINFOW startup{sizeof(STARTUPINFOW)};
        PROCESS_INFORMATION child{};
        wchar_t path[MAX_PATH]{}, args[] = L"test exit-denied";
        if (!GetModuleFileNameW(nullptr, path, MAX_PATH) ||
            !CreateProcessW(path, args, nullptr, nullptr, FALSE, 0, nullptr, nullptr, &startup, &child)) return 2;
        CloseHandle(child.hThread);
        const auto handle = child.hProcess;
        ark::broker::StartupReport report;
        report.observe(handle, 100);
        if (WaitForSingleObject(handle, 4000) != WAIT_OBJECT_0 || report.poll(101) != ERROR_ACCESS_DENIED || report.pending() || report.poll(102)) return 1;
        return 0;
    }
    if (argc == 3 && std::string_view(argv[2]) == "reminder-fixture") {
        using State = ark::web::ConnectionState;
        using ark::web::Tray;
        static_assert(Tray::badge(State::Ready).resource == ARK_ICON_OFFLINE);
        static_assert(Tray::badge(State::Waiting).resource == ARK_ICON_WAITING);
        static_assert(Tray::badge(State::Loading).resource == ARK_ICON_BUSY);
        static_assert(Tray::badge(State::Connected).resource == ARK_ICON_CONNECTED);
        static_assert(Tray::badge(State::RestartRequired).resource == ARK_ICON_ATTENTION);
        static_assert(Tray::badge(State::SessionFailed).resource == ARK_ICON_ERROR);
        for (int id = ARK_ICON_APP; id <= ARK_ICON_ERROR; ++id) {
            for (int size : {16, 20, 24, 32, 48}) {
                if (!LoadImageW(GetModuleHandleW(nullptr), MAKEINTRESOURCEW(id),
                                IMAGE_ICON, size, size, LR_SHARED)) return 6;
            }
        }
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
        using Phase = ark::broker::Phase;
        using State = ark::web::ConnectionState;
        ark::web::ConnectionStatus broker(argv[1]);
        if (broker.snapshot().lastFailure.observedAtMs) return 1;
        {
            ark::broker::Publisher publisher(argv[1]);
            publisher.update(Phase::Failed, ERROR_ACCESS_DENIED);
            const auto first = broker.publish(State::SessionFailed).lastFailure;
            if (!first.observedAtMs || first.code != ERROR_ACCESS_DENIED) return 2;
            if (broker.snapshot().currentError() != ERROR_ACCESS_DENIED) return 14;
            for (auto phase : {Phase::RestartRequired, Phase::Waiting, Phase::Loading}) {
                publisher.update(phase);
                const auto view = broker.snapshot();
                if (view.lastFailure.observedAtMs != first.observedAtMs || view.currentError()) return 3;
            }
            publisher.update(Phase::Failed, ERROR_TIMEOUT);
            if (broker.snapshot().lastFailure.code != ERROR_TIMEOUT) return 4;
        }
        const auto closed = broker.publish(State::Ready);
        if (closed.state() != State::Ready || closed.session.failed || closed.session.error ||
            closed.lastFailure.code != ERROR_TIMEOUT || closed.managedWait()) return 5;
        if (ark::web::ConnectionStatus(argv[1]).snapshot().lastFailure.observedAtMs) return 6;
        ark::broker::StartupReport report;
        report.observe(nullptr, 100);
        if (report.poll(5099) || !report.pending() || report.poll(5100) != ERROR_TIMEOUT ||
            report.pending() || report.poll(5101)) return 17;
        report.observe(nullptr, 200);
        report.clear();
        if (report.poll(6000)) return 18;
        auto view = broker.snapshot();
        for (auto state : {State::Ready, State::GameOpen, State::Failed, State::Connected,
                           State::Waiting, State::Running, State::Loading, State::Missing}) {
            view.observed = state;
            const bool enabled = state == State::Ready || state == State::GameOpen || state == State::Failed;
            if (ark::web::ConnectionRequestQueue::available(view) != enabled) return 19;
        }
        view.observed = State::Ready;
        if (std::wstring_view(ark::web::Tray::connectionLabel(view)) != L"Authorize connection...") return 21;
        view.session.phase = Phase::Waiting;
        if (std::wstring_view(ark::web::Tray::connectionLabel(view)) != L"Waiting for game") return 22;
        view.session.phase = Phase::Connected;
        if (std::wstring_view(ark::web::Tray::connectionLabel(view)) != L"Game connected") return 23;
        view.session.phase = Phase::Offline;
        view.managed = true;
        if (ark::web::ConnectionRequestQueue::available(view)) return 20;
        ark::web::ConnectionRequestQueue connections(broker);
        if (!connections.enqueue() || connections.enqueue() || !connections.pending() ||
            !connections.claim() || connections.claim() || !connections.dispatching() ||
            connections.enqueue()) return 10;
        {
            ark::web::ConnectionRequestQueue::Completion completion(connections);
            broker.publish(State::Failed, ERROR_ACCESS_DENIED, true);
            if (connections.snapshot().state() != State::Running) return 15;
        }
        if (connections.snapshot().state() != State::Failed) return 16;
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
        using namespace ark::connection;
        using ark::broker::Phase;
        const std::filesystem::path root(argv[1]);
        ark::web::ConnectionStatus broker(root);
        broker.publish(ark::web::ConnectionState::Ready);
        StopSignal signal(root);
        ark::broker::Publisher status(root);
        status.update(Phase::Waiting);
        const auto standalone = broker.snapshot();
        if (standalone.state() != ark::web::ConnectionState::Waiting || standalone.managedWait()) return 9;
        if (!signal.prepare() || waiting(root) || signal.cancel_wait()) return 2;
        {
            ark::broker::ScopedHandle marker(CreateEventW(nullptr, TRUE, FALSE, managed_name(root).c_str()));
            if (!marker.valid() || !managed(root) || !waiting(root)) return 3;
            for (auto phase : {Phase::Loading, Phase::Connected, Phase::Failed, Phase::Starting}) {
                status.update(phase);
                if (broker.snapshot().managedWait() || waiting(root) || signal.cancel_wait()) return 4;
            }
            for (auto phase : {Phase::Waiting, Phase::RestartRequired}) {
                status.update(phase);
                if (!broker.snapshot().managedWait() || !signal.prepare()) return 5;
                ark::broker::ScopedHandle observer(OpenEventW(SYNCHRONIZE, FALSE, stop_name(root).c_str()));
                if (!observer.valid() || stopped(observer.get()) || !signal.cancel_wait()) return 6;
                if (!stopped(observer.get()) || signal.prepare()) return 7;
            }
        }
        return signal.prepare() && !waiting(root) && !signal.cancel_wait() ? 0 : 8;
    }
    if (argc == 3 && std::string_view(argv[2]) == "stop-fixture") {
        const auto name = ark::connection::stop_name(argv[1]);
        ark::connection::SessionCancellation stop(name);
        if (!stop.valid() || ark::connection::stopped(stop.get())) return 2;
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
        using ark::broker::Phase;
        ark::broker::Publisher status(argv[1]);
        ark::broker::ScopedHandle marker(CreateEventW(nullptr, TRUE, FALSE,
            ark::connection::managed_name(argv[1]).c_str()));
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
        using State = ark::web::ConnectionState;
        auto attempts = std::make_shared<int>(0);
        auto state = std::make_shared<State>(State::Ready);
        const auto event = L"Local\\ArkFramework.Test.Connect." +
            std::to_wstring(GetCurrentProcessId());
        return ark::web::serve_single(argv[1], [](const std::string& url) {
            std::cout << url << std::endl;
            return true;
        }, event.c_str(), [attempts, state](ark::web::ConnectionAction action) {
            if (action == ark::web::ConnectionAction::Inspect) return ark::web::Observation{*state};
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
        if (std::getenv("ARK_TEST_TRAY_RESTART")) {
            const auto scope = event + L".Update." + ark::runtime::directory_id(argv[1]);
            ark::broker::ScopedHandle ticket(CreateEventW(nullptr, FALSE, TRUE, (scope + L".Restart").c_str()));
            if (!ticket.valid()) return 2;
            std::cout << "ready" << std::endl;
            std::string line;
            std::getline(std::cin, line);
            return WaitForSingleObject(ticket.get(), 0) == WAIT_TIMEOUT ? 0 : 3;
        }
        return ark::web::serve_single(argv[1], [](const std::string& url) {
            std::cout << url << std::endl;
            return true;
        }, event.c_str(), [](ark::web::ConnectionAction action) {
            // The single-instance fixture serves status only and rejects Enable.
            if (action != ark::web::ConnectionAction::Inspect) return ark::web::ConnectionState::Failed;
            return ark::web::ConnectionState::Ready;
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

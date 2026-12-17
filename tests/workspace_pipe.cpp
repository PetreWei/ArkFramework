#include <ark/workspace_pipe.h>
#include <future>
#include <iostream>
#include <thread>
using namespace ark::ipc;
using namespace std::chrono_literals;
#define CHECK(x) do { if (!(x)) { std::cerr << "Failed at " << __LINE__; return 1; } } while (0)

int main() {
    const auto name = endpoint(std::filesystem::current_path()) + L".test." + std::to_wstring(GetCurrentProcessId());
    Server server, duplicate;
    std::string reply;
    CHECK(ark::ipc::exchange(name, "status", reply) == Result::Offline);
    CHECK(server.open(name) && !duplicate.open(name));
    // A normal client can exchange messages but cannot request server rights.
    static_assert((clientAccess & FILE_CREATE_PIPE_INSTANCE) == 0);
    Handle excessive(CreateFileW(name.c_str(), GENERIC_READ | GENERIC_WRITE, 0, nullptr,
                                 OPEN_EXISTING, FILE_FLAG_OVERLAPPED, nullptr));
    CHECK(excessive.value == INVALID_HANDLE_VALUE && GetLastError() == ERROR_ACCESS_DENIED);
    CHECK(ark::ipc::exchange(name, std::string(requestLimit + 1, 'x'), reply) == Result::Offline);
    ReplyBuffer buffer;
    const void* address = nullptr;
    int count = 0;
    auto poll = [&] {
        server.poll([&](std::string_view message) {
            ++count;
            return message == "large" ? std::string(200000, 'x') : std::string(message);
        });
    };
    poll();
    for (auto request : {"status", "large", "command"}) {
        auto future = std::async(std::launch::async, [&] { return ark::ipc::exchange(name, request, reply, buffer); });
        while (future.wait_for(1ms) != std::future_status::ready) poll();
        CHECK(future.get() == Result::Ok);
        CHECK(buffer && (!address || address == buffer.get()));
        address = buffer.get();
        CHECK(reply == (std::string_view(request) == "large" ? std::string(200000, 'x') : std::string(request)));
        poll();
    }
    CHECK(count == 3);
    CHECK(ark::ipc::exchange(name, "lost", reply, 20) == Result::Unconfirmed);
    server.close();
    CHECK(duplicate.open(name));
    duplicate.poll([](auto) { return std::string(); });
    duplicate.close();
    return 0;
}

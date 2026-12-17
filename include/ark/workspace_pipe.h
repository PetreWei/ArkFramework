#pragma once
#include <ark/directory_id.h>
#include <array>
#include <memory>
#include <string_view>
#include <vector>

namespace ark::ipc {
inline constexpr unsigned protocol = 1;
inline constexpr DWORD requestLimit = 20 * 1024, replyLimit = 4 * 1024 * 1024;
inline std::wstring endpoint(const std::filesystem::path& root) {
    auto id = runtime::directory_id(root);
    return id.empty() ? L"" : L"\\\\.\\pipe\\ArkFramework.Workspace.v1." + id;
}

struct Handle {
    HANDLE value;
    explicit Handle(HANDLE h) : value(h) {}
    Handle(const Handle&) = delete;
    ~Handle() { if (value && value != INVALID_HANDLE_VALUE) CloseHandle(value); }
};

// Message clients never need FILE_CREATE_PIPE_INSTANCE (included in GENERIC_WRITE).
inline constexpr DWORD clientAccess = FILE_GENERIC_READ | FILE_WRITE_DATA | FILE_WRITE_ATTRIBUTES;
enum class Result { Ok, Offline, Busy, Unconfirmed };
using ReplyBuffer = std::unique_ptr<std::array<char, replyLimit>>;
// A client sends once. A timeout after dispatch is never a reason to resend.
inline Result exchange(const std::wstring& name, std::string_view request, std::string& response,
                       ReplyBuffer& buffer, DWORD timeout = 1900) {
    if (name.empty() || request.empty() || request.size() > requestLimit) return Result::Offline;
    Handle event(CreateEventW(nullptr, TRUE, FALSE, nullptr));
    if (!event.value) return Result::Offline;
    Handle pipe(CreateFileW(name.c_str(), clientAccess, 0, nullptr, OPEN_EXISTING,
        FILE_FLAG_OVERLAPPED | SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION, nullptr));
    if (pipe.value == INVALID_HANDLE_VALUE)
        return GetLastError() == ERROR_PIPE_BUSY ? Result::Busy : Result::Offline;
    DWORD mode = PIPE_READMODE_MESSAGE;
    if (!SetNamedPipeHandleState(pipe.value, &mode, nullptr, nullptr)) return Result::Offline;
    OVERLAPPED io{};
    io.hEvent = event.value;
    DWORD bytes{};
    // The pipe may return a full message. Only initialize the bytes we receive.
    if (!buffer) buffer = std::make_unique_for_overwrite<std::array<char, replyLimit>>();
    if (!TransactNamedPipe(pipe.value, const_cast<char*>(request.data()), static_cast<DWORD>(request.size()),
                           buffer->data(), replyLimit, &bytes, &io)) {
        if (GetLastError() != ERROR_IO_PENDING) return Result::Unconfirmed;
        if (WaitForSingleObject(event.value, timeout) != WAIT_OBJECT_0) {
            CancelIoEx(pipe.value, &io);
            GetOverlappedResult(pipe.value, &io, &bytes, TRUE);
            return Result::Unconfirmed;
        }
        if (!GetOverlappedResult(pipe.value, &io, &bytes, FALSE)) return Result::Unconfirmed;
    }
    response.assign(buffer->data(), bytes);
    return Result::Ok;
}

inline Result exchange(const std::wstring& name, std::string_view request, std::string& response,
                       DWORD timeout = 1900) {
    ReplyBuffer buffer;
    return exchange(name, request, response, buffer, timeout);
}

// All operations run on the owner thread. No worker survives plugin unload.
class Server {
    HANDLE pipe = INVALID_HANDLE_VALUE;
    Handle event{CreateEventW(nullptr, TRUE, FALSE, nullptr)};
    OVERLAPPED io{};
    std::array<char, requestLimit> input{};
    std::string output;
    enum State { Listen, Read, Write, Drain } state = Listen;
    bool pending = false;
    ULONGLONG deadline{};
    void reset() {
        DisconnectNamedPipe(pipe);
        state = Listen;
        deadline = 0;
        output.clear();
    }
public:
    Server() = default;
    Server(const Server&) = delete;
    ~Server() { close(); }
    void close() {
        if (pipe == INVALID_HANDLE_VALUE) return;
        if (pending) {
            DWORD ignored;
            CancelIoEx(pipe, &io);
            GetOverlappedResult(pipe, &io, &ignored, TRUE);
            pending = false;
        }
        reset();
        CloseHandle(pipe);
        pipe = INVALID_HANDLE_VALUE;
    }
    bool open(const std::wstring& name) {
        if (pipe != INVALID_HANDLE_VALUE) return true;
        if (name.empty() || !event.value) return false;
        // The elevated host and desktop client share a logon SID, but their
        // default DACLs can differ. Fail closed if the session cannot be identified.
        HANDLE raw{};
        if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &raw)) return false;
        Handle token(raw);
        DWORD size{};
        GetTokenInformation(raw, TokenLogonSid, nullptr, 0, &size);
        if (!size) return false;
        std::vector<BYTE> buffer(size);
        auto groups = reinterpret_cast<TOKEN_GROUPS*>(buffer.data());
        if (!GetTokenInformation(raw, TokenLogonSid, groups, size, &size) || groups->GroupCount != 1)
            return false;
        alignas(ACL) BYTE storage[sizeof(ACL) + sizeof(ACCESS_ALLOWED_ACE) + SECURITY_MAX_SID_SIZE]{};
        auto acl = reinterpret_cast<ACL*>(storage);
        SECURITY_DESCRIPTOR descriptor{};
        if (!InitializeAcl(acl, sizeof(storage), ACL_REVISION) ||
            !AddAccessAllowedAce(acl, ACL_REVISION, clientAccess, groups->Groups[0].Sid) ||
            !InitializeSecurityDescriptor(&descriptor, SECURITY_DESCRIPTOR_REVISION) ||
            !SetSecurityDescriptorDacl(&descriptor, TRUE, acl, FALSE)) return false;
        SECURITY_ATTRIBUTES security{sizeof(SECURITY_ATTRIBUTES), &descriptor, FALSE};
        pipe = CreateNamedPipeW(name.c_str(), PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED |
            FILE_FLAG_FIRST_PIPE_INSTANCE, PIPE_TYPE_MESSAGE | PIPE_READMODE_MESSAGE |
            PIPE_REJECT_REMOTE_CLIENTS, 1, 65536, requestLimit, 100, &security);
        return pipe != INVALID_HANDLE_VALUE;
    }
    template<class Respond> void poll(Respond respond) {
        if (pipe == INVALID_HANDLE_VALUE) return;
        for (int step = 0; step < 5; ++step) {
            if (state == Drain) {
                if (!PeekNamedPipe(pipe, nullptr, 0, nullptr, nullptr, nullptr) ||
                    GetTickCount64() >= deadline) { reset(); continue; }
                return;
            }
            DWORD bytes = 0;
            if (pending) {
                if (!GetOverlappedResult(pipe, &io, &bytes, FALSE)) {
                    if (GetLastError() == ERROR_IO_INCOMPLETE) {
                        if (deadline && GetTickCount64() >= deadline) CancelIoEx(pipe, &io);
                        return;
                    }
                    pending = false;
                    reset();
                    continue;
                }
                pending = false;
            } else {
                io = {};
                ResetEvent(event.value);
                io.hEvent = event.value;
                BOOL done = state == Listen ? ConnectNamedPipe(pipe, &io)
                    : state == Read ? ReadFile(pipe, input.data(), requestLimit, &bytes, &io)
                    : WriteFile(pipe, output.data(), static_cast<DWORD>(output.size()), &bytes, &io);
                if (!done) {
                    DWORD error = GetLastError();
                    if (error == ERROR_IO_PENDING) { pending = true; return; }
                    if (state != Listen || error != ERROR_PIPE_CONNECTED) { reset(); continue; }
                }
            }
            if (state == Listen) {
                deadline = GetTickCount64() + 2200;
                state = Read;
            } else if (state == Read) {
                try { output = respond(std::string_view(input.data(), bytes)); }
                catch (...) { reset(); return; }
                if (output.empty() || output.size() > replyLimit) { reset(); return; }
                state = Write;
            } else {
                state = Drain;
            }
        }
    }
};
}

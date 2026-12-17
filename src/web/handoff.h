#pragma once
#include <windows.h>
#include <bcrypt.h>
#include <array>
#include <optional>
#include <string>
#include "../broker/scoped_handle.h"

namespace ark::web {
// Cache the digest while this copy is still on disk. An update can rename the
// running executable and replace its path without affecting the loaded image.
inline std::string image_id() {
    std::wstring path(32768, L'\0');
    const auto n = GetModuleFileNameW(nullptr, path.data(), static_cast<DWORD>(path.size()));
    if (!n || n >= path.size()) return {};
    broker::ScopedHandle file(CreateFileW(path.c_str(), GENERIC_READ,
        FILE_SHARE_READ | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, FILE_FLAG_SEQUENTIAL_SCAN, nullptr));
    if (!file.valid()) return {};
    struct Hash {
        BCRYPT_ALG_HANDLE algorithm{};
        BCRYPT_HASH_HANDLE handle{};
        ~Hash() {
            if (handle) BCryptDestroyHash(handle);
            if (algorithm) BCryptCloseAlgorithmProvider(algorithm, 0);
        }
    } hash;
    if (BCryptOpenAlgorithmProvider(&hash.algorithm, BCRYPT_SHA256_ALGORITHM, nullptr, 0) < 0 ||
        BCryptCreateHash(hash.algorithm, &hash.handle, nullptr, 0, nullptr, 0, 0) < 0) return {};
    std::array<UCHAR, 32768> block;
    for (;;) {
        DWORD bytes = 0;
        if (!ReadFile(file.get(), block.data(), static_cast<DWORD>(block.size()), &bytes, nullptr)) return {};
        if (!bytes) break;
        if (BCryptHashData(hash.handle, block.data(), bytes, 0) < 0) return {};
    }
    std::array<UCHAR, 32> digest;
    if (BCryptFinishHash(hash.handle, digest.data(), static_cast<ULONG>(digest.size()), 0) < 0) return {};
    constexpr char hex[] = "0123456789abcdef";
    std::string result;
    for (auto b : digest) {
        result += hex[b >> 4];
        result += hex[b & 15];
    }
    return result;
}

inline const std::string& build_id() {
    static const auto id = image_id();
    return id;
}

// A tray restart lets one ordinary launch request a same-directory handoff,
// even for an identical build. No command-line switch or elevation is needed.
class RestartRequest {
    std::optional<broker::ScopedHandle> ticket_, child_;
public:
    bool start(const std::wstring& scope) {
        if (child_) return true;
        std::wstring image(32768, L'\0');
        const auto n = GetModuleFileNameW(nullptr, image.data(), static_cast<DWORD>(image.size()));
        if (!n || n >= image.size()) return false;
        image.resize(n);
        ticket_.emplace(CreateEventW(nullptr, FALSE, TRUE, (scope + L".Restart").c_str()));
        STARTUPINFOW startup{sizeof(startup)};
        PROCESS_INFORMATION process{};
        if (!ticket_->valid() || GetLastError() == ERROR_ALREADY_EXISTS ||
            !CreateProcessW(image.c_str(), nullptr, nullptr, nullptr, FALSE, 0, nullptr, nullptr, &startup, &process)) {
            ticket_.reset();
            return false;
        }
        CloseHandle(process.hThread);
        child_.emplace(process.hProcess);
        return true;
    }

    bool failed() {
        if (!child_ || WaitForSingleObject(child_->get(), 0) == WAIT_TIMEOUT) return false;
        child_.reset();
        ticket_.reset();
        return true;
    }

    static bool claim(const std::wstring& scope) {
        broker::ScopedHandle ticket(OpenEventW(SYNCHRONIZE, FALSE, (scope + L".Restart").c_str()));
        return ticket.valid() && WaitForSingleObject(ticket.get(), 0) == WAIT_OBJECT_0;
    }
};
} // namespace ark::web

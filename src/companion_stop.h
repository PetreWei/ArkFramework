#pragma once
#include "companion_status.h"
#include <optional>
#include <mutex>

namespace ark::companion {
// A previous owner may still be unwinding. Never reset its cancellation signal.
class StopSignal {
    std::filesystem::path root_;
    std::wstring name_;
    // Tray and authenticated Web requests share this one-way signal.
    mutable std::mutex mutex_;
    std::optional<loader::ScopedHandle> event_;
public:
    explicit StopSignal(const std::filesystem::path& root) : root_(root), name_(stop_name(root)) {}
    bool prepare() {
        const std::lock_guard lock(mutex_);
        if (name_.empty()) return false;
        if (!event_) event_.emplace(CreateEventW(nullptr, TRUE, FALSE, name_.c_str()));
        if (event_->valid() && WaitForSingleObject(event_->get(), 0) == WAIT_TIMEOUT) return true;
        event_.reset();
        return false;
    }
    bool cancel_wait() {
        const std::lock_guard lock(mutex_);
        if (!event_ || !waiting(root_) || !SetEvent(event_->get())) return false;
        // Drop our reference so a later session can create a fresh event.
        event_.reset();
        return true;
    }
    void cancel() const {
        const std::lock_guard lock(mutex_);
        if (event_) SetEvent(event_->get());
    }
};
inline bool stopped(HANDLE stop) {
    return stop && WaitForSingleObject(stop, 0) != WAIT_TIMEOUT;
}
} // namespace ark::companion

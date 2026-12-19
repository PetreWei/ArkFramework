#pragma once
#include "connection_session.h"
#include <optional>
#include <mutex>
#include <thread>

namespace ark::connection {
// Only workbench owners keep this marker open. A confirmed replacement
// acquires a reference before the outgoing host releases its own.
class HostLifetime {
    broker::ScopedHandle marker_;
public:
    explicit HostLifetime(const std::wstring& stopName)
        : marker_(stopName.empty() ? nullptr :
            CreateEventW(nullptr, TRUE, FALSE, (stopName + L".Owner").c_str())) {}
    bool valid() const { return marker_.valid(); }
};

// Convert either explicit cancellation or owner loss into a local stop.
// Opening the owner marker only for each probe avoids keeping it alive.
class SessionCancellation {
    broker::ScopedHandle source_;
    broker::ScopedHandle cancelled_;
    std::jthread observer_;
public:
    explicit SessionCancellation(const std::wstring& name)
        : source_(name.empty() ? nullptr : OpenEventW(SYNCHRONIZE, FALSE, name.c_str())),
          cancelled_(CreateEventW(nullptr, TRUE, FALSE, nullptr)) {
        if (!source_.valid() || !cancelled_.valid()) return;
        auto alive = [owner = name + L".Owner"] {
            broker::ScopedHandle probe(OpenEventW(SYNCHRONIZE, FALSE, owner.c_str()));
            return probe.valid();
        };
        if (!alive() || WaitForSingleObject(source_.get(), 0) != WAIT_TIMEOUT) return;
        observer_ = std::jthread([this, alive](std::stop_token done) {
            while (!done.stop_requested() &&
                   WaitForSingleObject(source_.get(), 200) == WAIT_TIMEOUT && alive()) {}
            SetEvent(cancelled_.get());
        });
    }
    bool valid() const { return observer_.joinable(); }
    HANDLE get() const { return valid() ? cancelled_.get() : nullptr; }
};

// A previous owner may still be unwinding. Never reset its cancellation signal.
class StopSignal {
    std::filesystem::path root_;
    std::wstring name_;
    // Tray and authenticated Web requests share this one-way signal.
    mutable std::mutex mutex_;
    std::optional<broker::ScopedHandle> event_;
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
} // namespace ark::connection

#pragma once

#include "connection_status.h"
#include <mutex>

namespace ark::web {
// Host-loop-owned admission for one connection start. It holds no launcher
// callback, performs no elevation and does not read or spawn processes. HTTP and the tray
// may only enqueue the fixed connect request; the host loop claims and
// completes it. Closing the broker discards unclaimed requests and blocks new
// ones during shutdown.
class ConnectionRequestQueue {
    enum class State { Idle, Queued, Dispatching, Closed };

public:
    static bool available(const ConnectionSnapshot& view) {
        return !view.managed && view.session.phase == broker::Phase::Offline &&
            (view.observed == ConnectionState::Ready || view.observed == ConnectionState::GameOpen ||
             view.observed == ConnectionState::Failed);
    }

private:
    const ConnectionStatus& status_;
    mutable std::mutex mutex_;
    State state_{State::Idle};

public:
    explicit ConnectionRequestQueue(const ConnectionStatus& status) : status_(status) {}

    bool enqueue() {
        const std::lock_guard lock(mutex_);
        if (state_ != State::Idle || !available(status_.snapshot())) return false;
        state_ = State::Queued;
        return true;
    }

    bool claim() {
        const std::lock_guard lock(mutex_);
        if (state_ != State::Queued) return false;
        if (!available(status_.snapshot())) {
            state_ = State::Idle;
            return false;
        }
        state_ = State::Dispatching;
        return true;
    }

    struct Completion {
        ConnectionRequestQueue& owner;
        explicit Completion(ConnectionRequestQueue& broker) : owner(broker) {}
        Completion(const Completion&) = delete;
        Completion& operator=(const Completion&) = delete;
        ~Completion() { owner.complete(); }
    };

    void complete() {
        const std::lock_guard lock(mutex_);
        if (state_ == State::Dispatching) state_ = State::Idle;
    }

    void close() {
        const std::lock_guard lock(mutex_);
        state_ = State::Closed;
    }

    ConnectionSnapshot snapshot() const {
        const std::lock_guard lock(mutex_);
        auto view = status_.snapshot();
        if (state_ == State::Queued || state_ == State::Dispatching)
            view.observed = ConnectionState::Running;
        return view;
    }

    bool pending() const {
        const std::lock_guard lock(mutex_);
        return state_ == State::Queued || state_ == State::Dispatching;
    }

    bool dispatching() const {
        const std::lock_guard lock(mutex_);
        return state_ == State::Dispatching;
    }
};
} // namespace ark::web

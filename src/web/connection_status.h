#pragma once

#include "connection_state.h"
#include "../runtime/connection_session.h"
#include <chrono>
#include <mutex>

namespace ark::web {
struct FailureObservation {
    DWORD code{};
    std::int64_t observedAtMs{};
};

// Read-only projection for the tray and HTTP status endpoint. The last
// inspection is a fallback when the live session has no published phase.
struct ConnectionSnapshot {
    ConnectionState observed;
    broker::Status session;
    bool managed;
    FailureObservation lastFailure;

    ConnectionState state() const {
        using Phase = broker::Phase;
        switch (session.phase) {
        case Phase::Starting:        return ConnectionState::Running;
        case Phase::Waiting:         return ConnectionState::Waiting;
        case Phase::RestartRequired: return ConnectionState::RestartRequired;
        case Phase::Loading:         return ConnectionState::Loading;
        case Phase::Connected:       return ConnectionState::Connected;
        case Phase::Failed:          return ConnectionState::SessionFailed;
        default:                     return observed;
        }
    }
    DWORD currentError(DWORD hostError = 0) const {
        if (session.phase == broker::Phase::Failed) return session.error;
        return session.phase == broker::Phase::Offline ? hostError : ERROR_SUCCESS;
    }

    bool managedWait() const {
        return managed && connection::is_waiting(session.phase);
    }
};

class ConnectionStatus {
    const std::filesystem::path root_;
    mutable std::mutex mutex_;
    ConnectionState observed_{ConnectionState::Unavailable};
    mutable FailureObservation lastFailure_;
    mutable bool failureActive_{};

    static std::int64_t nowMs() {
        using namespace std::chrono;
        return duration_cast<milliseconds>(system_clock::now().time_since_epoch()).count();
    }

    ConnectionSnapshot readLocked() const {
        const auto session = broker::read(root_);
        if (session.failed) {
            if (!failureActive_ || lastFailure_.code != session.error) {
                lastFailure_ = {session.error, nowMs()};
            }
        } else if (session.phase == broker::Phase::Connected) {
            lastFailure_ = {};
        }
        failureActive_ = session.failed;
        return {observed_, session, connection::managed(root_), lastFailure_};
    }
public:
    explicit ConnectionStatus(const std::filesystem::path& root) : root_(root) {}

    // Capture observations even without a browser. Never retain the game PID.
    // `attempt` marks a new explicit launch attempt so a repeated failure code
    // refreshes its timestamp without polling on its own advancing history.
    ConnectionSnapshot publish(ConnectionState state, DWORD error = 0, bool attempt = false) {
        const std::lock_guard lock(mutex_);
        if ((error || state == ConnectionState::Failed) && (attempt || observed_ != state || lastFailure_.code != error))
            lastFailure_ = {error, nowMs()};
        observed_ = state;
        if (state == ConnectionState::Connected) lastFailure_ = {};
        return readLocked();
    }

    ConnectionSnapshot snapshot() const {
        const std::lock_guard lock(mutex_);
        return readLocked();
    }
};
} // namespace ark::web

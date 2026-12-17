#pragma once

#include "connection_state.h"
#include "../companion_status.h"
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
    LauncherState observed;
    launcher::Status session;
    bool managed;
    FailureObservation lastFailure;

    LauncherState state() const {
        using Phase = launcher::Phase;
        switch (session.phase) {
        case Phase::Starting:        return LauncherState::Running;
        case Phase::Waiting:         return LauncherState::Waiting;
        case Phase::RestartRequired: return LauncherState::RestartRequired;
        case Phase::Loading:         return LauncherState::Loading;
        case Phase::Connected:       return LauncherState::Connected;
        case Phase::Failed:          return LauncherState::SessionFailed;
        default:                     return observed;
        }
    }
    bool managedWait() const {
        return managed && companion::is_waiting(session.phase);
    }
};

class StatusBroker {
    const std::filesystem::path root_;
    mutable std::mutex mutex_;
    LauncherState observed_{LauncherState::Unavailable};
    mutable FailureObservation lastFailure_;
    mutable bool failureActive_{};

    static std::int64_t nowMs() {
        using namespace std::chrono;
        return duration_cast<milliseconds>(system_clock::now().time_since_epoch()).count();
    }

    ConnectionSnapshot readLocked() const {
        const auto session = launcher::read(root_);
        if (session.failed) {
            if (!failureActive_ || lastFailure_.code != session.error) {
                lastFailure_ = {session.error, nowMs()};
            }
        } else if (session.phase == launcher::Phase::Connected) {
            lastFailure_ = {};
        }
        failureActive_ = session.failed;
        return {observed_, session, companion::managed(root_), lastFailure_};
    }
public:
    explicit StatusBroker(const std::filesystem::path& root) : root_(root) {}

    // Capture observations even without a browser. Never retain the game PID.
    ConnectionSnapshot publish(LauncherState state) {
        const std::lock_guard lock(mutex_);
        observed_ = state;
        if (state == LauncherState::Connected) lastFailure_ = {};
        return readLocked();
    }

    ConnectionSnapshot snapshot() const {
        const std::lock_guard lock(mutex_);
        return readLocked();
    }

    // Record a failure observed before a session exists, such as a denied UAC
    // prompt. Only an explicit launch attempt calls this, so polling cannot
    // advance the timestamp. The broker still performs no action itself.
    void recordFailure(std::uint32_t code) {
        const std::lock_guard lock(mutex_);
        lastFailure_ = {code, nowMs()};
    }
};
} // namespace ark::web

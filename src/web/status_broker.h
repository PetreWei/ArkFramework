#pragma once

#include "host.h"
#include "../companion_status.h"
#include <atomic>

namespace ark::web {
// Read-only projection for the tray and HTTP status endpoint. The last
// inspection is a fallback when the live session has no published phase.
struct ConnectionSnapshot {
    LauncherState observed;
    launcher::Status session;
    bool managed;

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
    std::atomic<LauncherState> observed_{LauncherState::Unavailable};
public:
    explicit StatusBroker(const std::filesystem::path& root) : root_(root) {}

    // Only the host loop publishes. Game PIDs stay with the notification owner.
    void publish(LauncherState state) { observed_.store(state); }

    ConnectionSnapshot snapshot() const {
        return {observed_.load(), launcher::read(root_), companion::managed(root_)};
    }
};
} // namespace ark::web

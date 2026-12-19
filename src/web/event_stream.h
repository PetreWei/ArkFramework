#pragma once
#include "provider.h"
#include "tray.h"
#include <httplib.h>
#include <atomic>
#include <chrono>
#include <functional>
#include <thread>

namespace ark::web {
// The host owns the data and counters until the HTTP workers have joined.
inline void bindEventStream(httplib::Server& server, const std::string& status, OperationProvider* provider,
                            const std::atomic<ConnectionState>& trayState, const std::atomic_bool& stopping,
                            std::atomic_int& streams, std::function<bool()> indexChanged, std::function<void()> touch) {
    using namespace httplib;
    using namespace std::chrono_literals;
    server.Get("/api/v1/events", [&, provider, indexChanged, touch](const Request& req, Response& res) {
        res.set_header("Cache-Control", "no-store");
        const bool badges = req.get_param_value("badge") == "1";
        // Leave three workers for short requests. New clients can accept a single
        // heartbeat instead of treating limited stream capacity as a disconnect.
        if (streams.fetch_add(1) >= 2) {
            --streams;
            if (req.get_param_value("fallback") == "1") {
                std::string body = indexChanged() ? R"({"changed":true)" : R"({"changed":false)";
                if (badges) body += std::string(R"(,"badge":")") + Tray::badge(trayState.load()).name + "\"";
                res.set_content(body + "}", "application/json; charset=utf-8");
            } else {
                res.status = 429;
            }
            return;
        }
        const bool battle = provider && req.get_param_value("battle") == "1";
        const bool delta = battle && req.get_param_value("delta") == "1";
        res.set_chunked_content_provider(
            "text/event-stream",
            [&, provider, indexChanged, touch, battle, badges, delta, base = std::string{}, previous = ConnectionState::Unavailable, changed = false, ticks = 0](size_t offset, DataSink& sink) mutable {
                if (offset) {
                    for (int i = 0; i < (battle ? 3 : 50) && !stopping; ++i) {
                        std::this_thread::sleep_for(100ms);
                        if (badges && !battle && previous != trayState.load()) break;
                        if (!sink.is_writable()) {
                            return false;
                        }
                    }
                }
                if (stopping) {
                    sink.done();
                    return true;
                }
                auto msg = offset ? std::string(": heartbeat\n\n")
                                  : "event: status\ndata: " + status + "\n\n";
                if (offset && !changed && (!battle || ++ticks % 16 == 0) && indexChanged()) {
                    changed = true;
                    msg = "event: index-changed\ndata: {}\n\n";
                }
                const auto current = trayState.load();
                if (badges && (!offset || previous != current)) {
                    previous = current;
                    msg += std::string("event: badge\ndata: ") + Tray::badge(current).name + "\n\n";
                }
                if (offset && battle) {
                    try {
                        const bool full = !delta || base.empty() || ticks % 10 == 0;
                        auto snapshot = full ? provider->status() : provider->streamStatus(base);
                        if (!snapshot.empty() && snapshot.find_first_of("\r\n")==std::string::npos) {
                            msg += full ? "event: battle\ndata: " : "event: battle-update\ndata: ";
                            msg += snapshot + "\n\n";
                            if (full && delta) base = std::move(snapshot);
                        }
                    } catch (...) { /* The client falls back to polling on stale data. */ }
                }
                if (!sink.write(msg.data(), msg.size())) {
                    return false;
                }
                touch();
                return true;
            },
            [&streams](bool) { --streams; });
    });
}
} // namespace ark::web

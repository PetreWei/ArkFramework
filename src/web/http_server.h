#pragma once
#include <httplib.h>
#include <functional>
#include <random>
#include <string>

namespace ark::web {
inline std::string bindLoopback(httplib::Server& server, const std::string& key,
                                const std::string& nonce, std::function<void()> touch) {
    using namespace httplib;
    server.new_task_queue = [] {
        return new ThreadPool(5, 5, 24);
    };
    server.set_read_timeout(3, 0).set_write_timeout(3, 0).set_keep_alive_max_count(1);
    server.set_payload_max_length(40 * 1024);
    server.set_default_headers(
        {{"X-Content-Type-Options", "nosniff"},
         {"Referrer-Policy", "no-referrer"},
         {"Content-Security-Policy",
          "default-src 'none'; script-src 'nonce-" + nonce +
              "'; style-src 'unsafe-inline'; connect-src 'self'; img-src blob: data:; "
              "frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
    // The OS ephemeral range can include ports blocked by Fetch. Bind directly
    // in the dynamic range and retry collisions without a separate probe.
    std::random_device entropy;
    std::uniform_int_distribution<int> dynamicPort(49152, 65535);
    int port = 0;
    for (int attempt = 0; attempt < 64; ++attempt) {
        const int candidate = dynamicPort(entropy);
        if (server.bind_to_port("127.0.0.1", candidate)) {
            port = candidate;
            break;
        }
    }
    if (!port) return {};
    const std::string host = "127.0.0.1:" + std::to_string(port);
    const std::string origin = "http://" + host;
    server.set_pre_routing_handler([host, origin, key, touch](const Request& req, Response& res) {
        using R = Server::HandlerResponse;
        if (req.get_header_value_count("Host") != 1 || req.get_header_value("Host") != host ||
            (req.has_header("Origin") && (req.get_header_value_count("Origin") != 1 ||
                                          req.get_header_value("Origin") != origin)) ||
            (req.has_header("Sec-Fetch-Site") && req.get_header_value("Sec-Fetch-Site") != "none" &&
             req.get_header_value("Sec-Fetch-Site") != "same-origin")) {
            res.status = 403;
            return R::Handled;
        }
        if (req.path != "/" && (req.get_header_value_count("Authorization") != 1 ||
                                req.get_header_value("Authorization") != "Bearer " + key)) {
            res.status = 401;
            return R::Handled;
        }
        if (req.method != "GET" && !(req.method == "POST" && (req.path == "/api/v1/stop" ||
            req.path == "/api/v1/battle" || req.path == "/api/v1/system" ||
            req.path == "/api/v1/squads" || req.path == "/api/v1/draft" ||
            req.path.starts_with("/api/v1/plans/") || req.path.starts_with("/api/v1/runs/")))) {
            res.status = 405;
            return R::Handled;
        }
        if (req.path != "/") {
            touch();
        }
        return R::Unhandled;
    });
    return origin;
}
} // namespace ark::web

#pragma once

#include "provider.h"
#include <httplib.h>

namespace ark::web {
// The host owns the provider until all HTTP workers have stopped.
inline void bind_provider_routes(httplib::Server& server, StageProvider* provider, const std::string& origin) {
    // Bind read operations explicitly. Only the write route accepts a body.
    auto query = [provider](std::string (StageProvider::*read)()) {
        return [provider, read](const httplib::Request&, httplib::Response& res) {
            res.set_header("Cache-Control", "no-store");
            if (!provider) { res.status = 404; return; }
            try {
                auto body = (provider->*read)();
                if (body.empty()) res.status = 404;
                else res.set_content(body, "application/json; charset=utf-8");
            } catch (...) { res.status = 500; }
        };
    };
    server.Get("/api/v1/squads", query(&StageProvider::slots));
    server.Get(R"(/api/v1/history(?:/([0-9]{1,7}))?)", [provider](const httplib::Request& req, httplib::Response& res) {
        res.set_header("Cache-Control", "no-store");
        if (!provider) { res.status = 404; return; }
        try {
            const unsigned offset = req.matches[1].matched ? std::stoul(req.matches[1].str()) : 0;
            const auto stage = req.get_param_value("stage");
            if (stage.size()>160 || stage.find_first_of("\r\n")!=std::string::npos) { res.status=400; return; }
            res.set_content(provider->history(offset, stage), "application/json; charset=utf-8");
        } catch (...) { res.status = 500; }
    });
    server.Get("/api/v1/training", query(&StageProvider::training));
    server.Get("/api/v1/battle", query(&StageProvider::status));
    auto write = [provider, &origin](std::string (StageProvider::*save)(const std::string&)) {
        return [provider, save, origin](const httplib::Request& req, httplib::Response& res) {
            res.set_header("Cache-Control", "no-store");
            if (!provider) { res.status = 404; return; }
            if (req.get_header_value("Origin") != origin ||
                req.get_header_value("Content-Type") != "application/json") {
                res.status = 403;
                return;
            }
            if (req.path != "/api/v1/squads" && req.body.size() > 16384) { res.status = 413; return; }
            try {
                auto body = (provider->*save)(req.body);
                if (body.empty()) res.status = 400;
                else res.set_content(body, "application/json; charset=utf-8");
            } catch (...) { res.status = 400; }
        };
    };
    server.Post("/api/v1/battle", write(&StageProvider::edit));
    server.Post("/api/v1/squads", write(&StageProvider::saveSquad));
}
} // namespace ark::web

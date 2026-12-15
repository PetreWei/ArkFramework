#pragma once
#include <ark/runtime_paths.h>
#include <httplib.h>
#include <fstream>
#include <mutex>

namespace ark::web {
// One revision per server session. Stale tabs cannot overwrite a newer draft.
class DraftRoutes {
    std::mutex draftMutex;
    unsigned long long revision = 0;
    const std::filesystem::path draft;
public:
    explicit DraftRoutes(const std::filesystem::path& root)
        : draft(ark::paths::config(root, "web-draft.json")) {}

    void bind(httplib::Server& server, std::string origin, std::string (*randomName)()) {
        server.Get("/api/v1/draft", [this](const httplib::Request&, httplib::Response& res) {
            std::lock_guard lock(draftMutex);
            res.set_header("Cache-Control", "no-store");
            res.set_header("ETag", "\"" + std::to_string(revision) + "\"");
            std::error_code error;
            if (!std::filesystem::exists(draft, error)) {
                if (error) res.status = 500;
                else res.set_content("null", "application/json; charset=utf-8");
                return;
            }
            const auto size = std::filesystem::file_size(draft, error);
            if (error || size > 16384) { res.status = 500; return; }
            std::string body(static_cast<size_t>(size), ' ');
            std::ifstream file(draft, std::ios::binary);
            if (!file.read(body.data(), static_cast<std::streamsize>(size))) { res.status = 500; return; }
            res.set_content(body, "application/json; charset=utf-8");
        });
        server.Post("/api/v1/draft", [this, origin, randomName](const httplib::Request& req, httplib::Response& res) {
            if (req.get_header_value("Origin") != origin ||
                req.get_header_value("Content-Type") != "application/json") {
                res.status = 403;
                return;
            }
            // Opaque browser state, validated against the loaded catalog by the UI.
            if (!req.body.starts_with("{\"version\":1,") || !req.body.ends_with('}')) {
                res.status = 400;
                return;
            }
            std::lock_guard lock(draftMutex);
            if (req.get_header_value("If-Match") != "\"" + std::to_string(revision) + "\"") {
                res.status = 412;
                return;
            }
            const auto temp = draft.parent_path() / ("web-draft-" + randomName() + ".tmp");
            std::ofstream file(temp, std::ios::binary);
            file << req.body;
            file.close();
            if (!file || !MoveFileExW(temp.c_str(), draft.c_str(),
                                      MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
                DeleteFileW(temp.c_str());
                res.status = 500;
                return;
            }
            res.set_header("ETag", "\"" + std::to_string(++revision) + "\"");
            res.status = 204;
        });
    }
};
} // namespace ark::web

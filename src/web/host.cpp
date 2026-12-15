#include <ark/runtime_paths.h>
#include "host.h"

#include <httplib.h>

// Windows types must be available before the BCrypt declarations.
#include <bcrypt.h>
#include "../loader/scoped_handle.h"

#include <atomic>
#include <chrono>
#include <fstream>
#include <thread>
#include <mutex>

#include "provider.h"
#include "offline_catalog.h"
#include "tray.h"
#include "system.h"
#include "draft_routes.h"
#include "handoff.h"
#include "resource_catalog.h"

namespace ark::web {
using namespace std::chrono_literals;
using namespace httplib;
using Clock = std::chrono::steady_clock;
std::string_view page();
bool game_minimized(const std::filesystem::path& root) {
    return runtime_window_minimized(root);
}

namespace {
std::string secret() {
    unsigned char bytes[32];
    if (BCryptGenRandom(nullptr, bytes, sizeof bytes, BCRYPT_USE_SYSTEM_PREFERRED_RNG)) {
        throw std::runtime_error("random");
    }
    std::string out;
    constexpr char hex[] = "0123456789abcdef";
    for (auto byte : bytes) {
        out += hex[byte >> 4];
        out += hex[byte & 15];
    }
    return out;
}

std::string quote(const char* value) {
    std::string out = "\"";
    for (; *value; ++value) {
        if (*value == '"' || *value == '\\') {
            out += '\\';
        }
        out += static_cast<unsigned char>(*value) < 32 ? ' ' : *value;
    }
    return out + '"';
}

std::string list(const ArkResourcesV1& api, bool stages) {
    std::string out = "[";
    auto count = stages ? api.stage_count : api.character_count;
    auto at = stages ? api.stage_at : api.character_at;
    for (unsigned i = 0; i < count; ++i) {
        ArkResourceEntryV1 e{};
        if (!at(api.context, i, &e)) {
            throw std::runtime_error("catalog");
        }
        if (i) {
            out += ',';
        }
        out += "{\"id\":" + quote(e.id) + ",\"name\":" + quote(e.name) +
               ",\"code\":" + quote(e.code) + ",\"category\":" + quote(e.category) +
               ",\"rarity\":" + std::to_string(e.rarity) + "}";
    }
    return out + ']';
}

struct Data {
    resources::ResourceCatalog catalog;
    OfflineCatalog offline;
    std::unique_ptr<StageProvider> provider;
    std::string stages, operators, status;

    explicit Data(const std::filesystem::path& root) {
        bool loaded = catalog.load(root);
        auto& a = *catalog.service();
        stages = list(a, true);
        operators = list(a, false);
#ifdef ARK_STAGE_PROVIDER
        if (loaded) {
            provider = loadProvider(root);
        }
#endif
        if (loaded && !provider) offline.load(root);
        status = "{\"version\":1,\"workspaceVersion\":" + std::to_string(workspace_version) +
                 ",\"loaded\":" + std::string(loaded ? "true" : "false") +
                 ",\"stages\":" + std::to_string(a.stage_count) +
                 ",\"operators\":" + std::to_string(a.character_count) +
                 ",\"catalog\":" + (provider || !offline.metadata().empty() ? "true" : "false") +
                 ",\"details\":" + (provider ? "true" : "false") + "}";
    }
};

void cached(const Request& req, Response& res, const std::string& body, const char* mime) {
    auto tag = "\"" + std::to_string(std::hash<std::string>{}(body)) + "\"";
    res.set_header("Cache-Control", "private, no-cache");
    res.set_header("ETag", tag);
    if (req.get_header_value("If-None-Match") == tag) {
        res.status = 304;
    } else {
        res.set_content(body, mime);
    }
}

constexpr auto json = "application/json; charset=utf-8";
} // namespace

static int serve_impl(const std::filesystem::path& root, const Open& open, int idleSeconds,
                      HANDLE activation, Tray* tray, const Launcher& launcher = {},
                      HANDLE handoff = nullptr, HANDLE closing = nullptr) {
    auto key = secret();
    auto nonce = secret();
    std::string html(page());
    html.replace(html.find("arkpreview"), 10, nonce);
    const auto base = std::filesystem::absolute(root).lexically_normal();
    const auto index = ark::paths::resources(base);
    std::error_code ec;
    auto stamp = std::filesystem::last_write_time(index, ec);
    Data data(base);
    if (data.provider && data.provider->version() != workspace_version) return 5;
    System system(base);
    auto inspect = [&] { return launcher ? launcher(false) : LauncherState::Unavailable; };
    std::atomic<LauncherState> launcherState{inspect()};
    auto nextCheck = Clock::now() + 1s;
    std::atomic_bool trayReady{tray && tray->installed()};
    std::atomic_bool stopping{false};
    std::atomic_int streams{0};
    std::atomic<Clock::duration::rep> last{Clock::now().time_since_epoch().count()};
    auto touch = [&] {
        last.store(Clock::now().time_since_epoch().count());
    };
    DraftRoutes drafts(base);
    Server server;
    server.new_task_queue = [] {
        return new ThreadPool(5, 5, 24);
    };
    server.set_read_timeout(3, 0).set_write_timeout(3, 0).set_keep_alive_max_count(1);
    server.set_payload_max_length(16384);
    server.set_default_headers(
        {{"X-Content-Type-Options", "nosniff"},
         {"Referrer-Policy", "no-referrer"},
         {"Content-Security-Policy",
          "default-src 'none'; script-src 'nonce-" + nonce +
              "'; style-src 'unsafe-inline'; connect-src 'self'; img-src blob: data:; "
              "frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
    int port = server.bind_to_any_port("127.0.0.1");
    if (port <= 0) {
        return 2;
    }
    const std::string host = "127.0.0.1:" + std::to_string(port);
    const std::string origin = "http://" + host;
    server.set_pre_routing_handler([&](const Request& req, Response& res) {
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
            req.path == "/api/v1/squads" || req.path == "/api/v1/draft"))) {
            res.status = 405;
            return R::Handled;
        }
        if (req.path != "/") {
            touch();
        }
        return R::Unhandled;
    });
    server.Get("/", [&](const Request&, Response& res) {
        res.set_header("Cache-Control", "no-store");
        res.set_content(html, "text/html; charset=utf-8");
    });
    // Bind read operations explicitly. Only the write route accepts a body.
    auto query = [&](std::string (StageProvider::*read)()) {
        return [&, read](const Request&, Response& res) {
            res.set_header("Cache-Control", "no-store");
            if (!data.provider) { res.status = 404; return; }
            try {
                auto body = (data.provider.get()->*read)();
                if (body.empty()) res.status = 404;
                else res.set_content(body, json);
            } catch (...) { res.status = 500; }
        };
    };
    server.Get("/api/v1/catalog", [&](const Request& req, Response& res) {
        if (!data.provider) {
            if (data.offline.metadata().empty()) res.status = 404;
            else cached(req, res, data.offline.metadata(), json);
            return;
        }
        try { cached(req, res, data.provider->metadata(), json); }
        catch (...) { res.status = 500; }
    });
    server.Get("/api/v1/squads", query(&StageProvider::slots));
    server.Get("/api/v1/history", query(&StageProvider::history));
    server.Get("/api/v1/training", query(&StageProvider::training));
    server.Get("/api/v1/battle", query(&StageProvider::status));
    auto write = [&](std::string (StageProvider::*save)(const std::string&)) {
        return [&, save](const Request& req, Response& res) {
            res.set_header("Cache-Control", "no-store");
            if (!data.provider) { res.status = 404; return; }
            if (req.get_header_value("Origin") != origin ||
                req.get_header_value("Content-Type") != "application/json") {
                res.status = 403;
                return;
            }
            try {
                auto body = (data.provider.get()->*save)(req.body);
                if (body.empty()) res.status = 400;
                else res.set_content(body, json);
            } catch (...) { res.status = 400; }
        };
    };
    server.Post("/api/v1/battle", write(&StageProvider::edit));
    server.Post("/api/v1/squads", write(&StageProvider::saveSquad));

    drafts.bind(server, origin, secret);
    server.Get("/api/v1/system", [&](const Request&, Response& res) {
        res.set_header("Cache-Control", "no-store");
        res.set_content(system.describe(trayReady.load(), static_cast<int>(launcherState.load()), build_id().substr(0, 10)), json);
    });
    server.Get("/api/v1/logs", [&](const Request&, Response& res) {
        res.set_header("Cache-Control", "no-store");
        res.set_content(system.logs(), "text/plain; charset=utf-8");
    });
    server.Post("/api/v1/system", [&](const Request& req, Response& res) {
        if (req.get_header_value("Origin") != origin ||
            req.get_header_value("Content-Type") != "text/plain") {
            res.status = 403;
            return;
        }
        const auto& body = req.body;
        if (body.size() > 32) { res.status = 400; return; }
        if (body.starts_with("plugin:") && body.size() >= 12 && body[8] == ':' && body[10] == ':') {
            res.status = system.change(body[7] - '0', body[9] - '0', body.substr(11));
            return;
        }
        auto sep = body.find('=');
        res.status = sep != std::string::npos && system.save(body.substr(0, sep), body.substr(sep+1))
                     ? 204 : 400;
    });
    server.Get("/api/v1/status", [&](const Request&, Response& res) {
        res.set_header("Cache-Control", "no-store");
        res.set_content(data.status, json);
    });
    server.Get("/api/v1/stages",
               [&](const Request& r, Response& s) { cached(r, s, data.stages, json); });
    server.Get("/api/v1/operators",
               [&](const Request& r, Response& s) { cached(r, s, data.operators, json); });
    server.Get(R"(/api/v1/stages/([A-Za-z0-9_#-]+))", [&](const Request& r, Response& s) {
        auto a = data.catalog.service();
        ArkResourceEntryV1 e{};
        if (!a->stage(a->context, r.matches[1].str().c_str(), &e)) {
            s.status = 404;
            return;
        }
        try {
            auto body = data.provider ? data.provider->detail(e.id) : data.offline.detail(e.id);
            if (body.empty()) {
                s.status = 404;
            } else {
                cached(r, s, body, json);
            }
        } catch (...) {
            s.status = 422;
        }
    });
    server.Get(R"(/api/v1/avatars/([A-Za-z0-9_]+))", [&](const Request& r, Response& s) {
        auto a = data.catalog.service();
        auto id = r.matches[1].str();
        auto n = a->avatar(a->context, id.c_str(), nullptr, 0);
        std::string bytes(n, '\0');
        if (!n || a->avatar(a->context, id.c_str(), bytes.data(), n) != n) {
            s.status = 404;
            return;
        }
        cached(r, s, bytes, "image/png");
    });
    auto resources = base;
    for (int i = 0; i < 6; ++i) {
        if (std::filesystem::is_directory(resources / "ArknightsGameResource" / "enemy", ec)) {
            resources /= "ArknightsGameResource";
            break;
        }
        resources = resources.parent_path();
    }
    server.Get(R"(/api/v1/images/(enemy_[a-zA-Z0-9_]+|char_[a-zA-Z0-9_]+))",
               [&](const Request& r, Response& s) {
        if (resources.filename() != "ArknightsGameResource") { s.status = 404; return; }
        const auto id = r.matches[1].str();
        auto file = id.starts_with("enemy_") ? resources / "enemy" / (id + ".png")
                                            : resources / "portrait" / (id + "_1.png");
        std::error_code missing;
        if (id.starts_with("char_") && !std::filesystem::is_regular_file(file, missing)) {
            file = resources / "portrait" / (id + "_2.png");
        }
        std::ifstream in(file, std::ios::binary | std::ios::ate);
        auto size = in.tellg();
        if (size < 24 || size > 4 * 1024 * 1024) { s.status = 404; return; }
        std::string body(static_cast<size_t>(size), '\0');
        if (!in.seekg(0).read(body.data(), size) || !body.starts_with("\x89PNG\r\n\x1a\n")) {
            s.status = 404;
            return;
        }
        cached(r, s, body, "image/png");
    });
    const auto indexChanged = [&] {
        std::error_code error;
        return std::filesystem::last_write_time(index, error) != stamp;
    };
    server.Get("/api/v1/events", [&](const Request& req, Response& res) {
        res.set_header("Cache-Control", "no-store");
        // Leave three workers for short requests. New clients can accept a single
        // heartbeat instead of treating limited stream capacity as a disconnect.
        if (streams.fetch_add(1) >= 2) {
            --streams;
            if (req.get_param_value("fallback") == "1") {
                res.set_content(indexChanged() ? R"({"changed":true})" : R"({"changed":false})", json);
            } else {
                res.status = 429;
            }
            return;
        }
        res.set_chunked_content_provider(
            "text/event-stream",
            [&, changed = false](size_t offset, DataSink& sink) mutable {
                if (offset) {
                    for (int i = 0; i < 50 && !stopping; ++i) {
                        std::this_thread::sleep_for(100ms);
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
                                  : "event: status\ndata: " + data.status + "\n\n";
                if (offset && !changed && indexChanged()) {
                    changed = true;
                    msg = "event: index-changed\ndata: {}\n\n";
                }
                if (!sink.write(msg.data(), msg.size())) {
                    return false;
                }
                touch();
                return true;
            },
            [&](bool) { --streams; });
    });
    server.Post("/api/v1/stop", [&](const Request&, Response& res) {
        if (closing) SetEvent(closing);
        res.status = 204;
        stopping = true;
    });
    std::thread listener([&] {
        server.listen_after_bind();
        stopping = true;
    });
    int code = 0;
    try {
        server.wait_until_ready();
        if (!server.is_running() || !open(origin + "/#" + key)) {
            code = 3;
        }
        // A launch burst while loading the catalog is covered by the initial open.
        auto lastOpen = Clock::now();
        while (!code && !stopping) {
            if (handoff && WaitForSingleObject(handoff, 0) == WAIT_OBJECT_0) break;
            const auto action = tray ? tray->pump() : Tray::Idle;
            if (tray) trayReady = tray->installed();
            if (launcher && (action == Tray::StartNative || Clock::now() >= nextCheck)) {
                launcherState = launcher(action == Tray::StartNative);
                nextCheck = Clock::now() + 1s;
            }
            if (action == Tray::Exit || action == Tray::Restart) {
                code = action == Tray::Restart ? -1 : 0;
                break;
            }
            if (action == Tray::OpenPage ||
                (activation && WaitForSingleObject(activation, 0) == WAIT_OBJECT_0)) {
                touch();
                if (Clock::now() - lastOpen >= 1500ms) {
                    open(origin + "/#" + key);
                    lastOpen = Clock::now();
                }
            }
            if (!tray && Clock::now() - Clock::time_point(Clock::duration(last.load())) >=
                std::chrono::seconds(idleSeconds)) break;
            std::this_thread::sleep_for(100ms);
        }
    } catch (...) {
        code = 4;
    }
    if (closing && code != -1) SetEvent(closing);
    stopping = true;
    server.stop();
    listener.join();
    return code;
}

int serve(const std::filesystem::path& root, const Open& open, int idleSeconds) {
    return serve_impl(root, open, idleSeconds, nullptr, nullptr);
}

int serve_single(const std::filesystem::path& root, const Open& open, const wchar_t* eventName,
                 const Launcher& launcher, const std::function<bool()>& confirmUpdate) {
    const auto directory = runtime::directory_id(root);
    const auto& digest = build_id();
    const auto scope = std::wstring(eventName) + L".Update." + directory;
    const auto version = scope + L"." + std::wstring(digest.begin(), digest.end());
    const bool eligible = !directory.empty() && !digest.empty();
    const auto closingName = std::wstring(eventName) + L".Closing";
    ULONGLONG deadline = 0;
    for (;;) {
        // Release our activation handle before waiting for the former owner.
        if (deadline) {
            if (GetTickCount64() >= deadline) return 6;
            Sleep(100);
        }
        loader::ScopedHandle activation(CreateEventW(nullptr, FALSE, FALSE, eventName));
        const auto error = GetLastError();
        if (!activation.valid()) return 5;
        if (error == ERROR_ALREADY_EXISTS) {
            // Never send an activation to an owner draining HTTP workers.
            loader::ScopedHandle closing(OpenEventW(SYNCHRONIZE, FALSE, closingName.c_str()));
            if (closing.valid() && WaitForSingleObject(closing.get(), 0) == WAIT_OBJECT_0) {
                if (!deadline) deadline = GetTickCount64() + 12000;
                continue;
            }
            if (deadline) {
                loader::ScopedHandle same(OpenEventW(SYNCHRONIZE, FALSE, version.c_str()));
                if (same.valid()) return SetEvent(activation.get()) ? 0 : 5;
                continue;
            }
            loader::ScopedHandle current(OpenEventW(SYNCHRONIZE, FALSE, version.c_str()));
            if (eligible && !current.valid() && confirmUpdate) {
                loader::ScopedHandle request(OpenEventW(EVENT_MODIFY_STATE, FALSE, scope.c_str()));
                if (request.valid()) {
                    if (!confirmUpdate()) return SetEvent(activation.get()) ? 0 : 5;
                    if (!SetEvent(request.get())) return 5;
                    deadline = GetTickCount64() + 12000;
                    continue;
                }
            }
            // Older builds and different runtime directories retain the old behavior.
            return SetEvent(activation.get()) ? 0 : 5;
        }
        loader::ScopedHandle marker(eligible ? CreateEventW(nullptr, TRUE, FALSE, version.c_str()) : nullptr);
        loader::ScopedHandle handoff(marker.valid() ? CreateEventW(nullptr, FALSE, FALSE, scope.c_str()) : nullptr);
        loader::ScopedHandle closing(CreateEventW(nullptr, TRUE, FALSE, closingName.c_str()));
        if (closing.valid()) ResetEvent(closing.get());
        Tray tray(launcher);
        int result;
        do {
            result = serve_impl(root, open, 60, activation.get(), &tray, launcher,
                                handoff.valid() ? handoff.get() : nullptr, closing.valid() ? closing.get() : nullptr);
        } while (result == -1);
        return result;
    }
}
} // namespace ark::web

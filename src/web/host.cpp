#include <ark/runtime_paths.h>
#include "host.h"

#include <httplib.h>

// Windows types must be available before the BCrypt declarations.
#include <bcrypt.h>
#include "../broker/scoped_handle.h"

#include <atomic>
#include <chrono>
#include <fstream>
#include <format>
#include <thread>
#include <mutex>

#include "provider_routes.h"
#include "offline_catalog.h"
#include "tray.h"
#include "system.h"
#include "connection_broker.h"
#include "draft_routes.h"
#include "handoff.h"
#include "../companion_stop.h"
#include "resource_catalog.h"

namespace ark::web {
using namespace std::chrono_literals;
using namespace httplib;
using Clock = std::chrono::steady_clock;
std::string_view page();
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
    OfflineCatalog offline, previews, presets, tactics;
    std::unique_ptr<StageProvider> provider;
    std::string stages, operators, status;

    explicit Data(const std::filesystem::path& root) {
        bool loaded = catalog.load(root);
        auto& a = *catalog.service();
        stages = list(a, true);
        operators = list(a, false);
        unsigned protocol = workspace_version;
        if (loaded) {
            try { provider = loadProvider(root); }
            catch (const IncompatibleProvider&) { protocol = 0; }
        }
        if (loaded && !provider) offline.load(root);
        if (loaded) {
            previews.load(root, "previews-v1");
            presets.load(root, "presets-v1");
            tactics.load(root, "tactics-v1");
        }
        status = "{\"version\":1,\"workspaceVersion\":" + std::to_string(protocol) +
                 ",\"loaded\":" + std::string(loaded ? "true" : "false") +
                 ",\"stages\":" + std::to_string(a.stage_count) +
                 ",\"operators\":" + std::to_string(a.character_count) +
                 ",\"previews\":" + (previews.metadata().empty() ? "false" : "true") +
                 ",\"tactics\":" + (tactics.metadata().empty() ? "false" : "true") +
                 ",\"presets\":" + (presets.metadata().empty() ? "false" : "true") +
                 ",\"catalog\":" + (provider || !offline.metadata().empty() ? "true" : "false") +
                 ",\"details\":" + (provider ? "true" : "false") + "}";
    }
};

std::string entity_tag(const std::string& body) {
    return "\"" + std::to_string(std::hash<std::string>{}(body)) + "\"";
}

void respond_cached(const Request& req, Response& res, const std::string& body, const char* mime,
                    const std::string& tag) {
    res.set_header("Cache-Control", "private, no-cache");
    res.set_header("ETag", tag);
    if (req.get_header_value("If-None-Match") == tag) {
        res.status = 304;
    } else {
        res.set_content(body, mime);
    }
}

void cached(const Request& req, Response& res, const std::string& body, const char* mime) {
    respond_cached(req, res, body, mime, entity_tag(body));
}

constexpr auto json = "application/json; charset=utf-8";

// Only use for immutable data owned by Data, which outlives the server.
auto static_json(const std::string& body) {
    return [&body, tag = entity_tag(body)](const Request& req, Response& res) {
        respond_cached(req, res, body, json, tag);
    };
}
} // namespace

static int serve_impl(const std::filesystem::path& root, const Open& open, int idleSeconds,
                      StatusBroker& status, HANDLE activation, Tray* tray, const Launcher& launcher = {},
                      HANDLE handoff = nullptr, HANDLE closing = nullptr, companion::StopSignal* companionStop = nullptr) {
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
    ConnectionBroker connections(status);
    std::atomic<LauncherState> trayState{LauncherState::Unavailable};
    auto lastState = LauncherState::Unavailable;
    DWORD lastError = 0;
    auto publish = [&](Observation current, bool attempt = false) {
        const auto snapshot = status.publish(current.state, current.error, attempt);
        const auto state = snapshot.state();
        const auto error = snapshot.currentError(current.error);
        const bool failed = state == LauncherState::Failed || state == LauncherState::SessionFailed;
        if (state != lastState || error != lastError || (attempt && failed)) {
            lastError = error;
            lastState = state;
            std::error_code ignored;
            const auto logs = base / "logs";
            std::filesystem::create_directories(logs, ignored);
            if (!ignored) {
                std::ofstream log(logs / "ArkFramework.log", std::ios::app);
                SYSTEMTIME time{};
                GetLocalTime(&time);
                log << std::format("[{:04}-{:02}-{:02} {:02}:{:02}:{:02}.{:03}][PID {}][{}][Session] {} (error {})\n",
                    time.wYear, time.wMonth, time.wDay, time.wHour, time.wMinute, time.wSecond,
                    time.wMilliseconds, GetCurrentProcessId(), failed ? "ERROR" : "INFO",
                    connectionLabel(state), error);
            }
        }
        trayState.store(state);
        if (tray) tray->showState({snapshot.state(), current.gamePid});
    };
    if (launcher) publish(launcher(CompanionAction::Inspect));
    auto nextCheck = Clock::now() + 1s;
    std::atomic_bool trayReady{tray && tray->installed()};
    std::atomic_bool stopping{false}, quitRequested{false};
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
    server.set_payload_max_length(40 * 1024);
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
    server.Get("/", [&](const Request&, Response& res) {
        res.set_header("Cache-Control", "no-store");
        res.set_content(html, "text/html; charset=utf-8");
    });
    if (data.provider) {
        server.Get("/api/v1/catalog", [&](const Request& req, Response& res) {
            try { cached(req, res, data.provider->metadata(), json); }
            catch (...) { res.status = 500; }
        });
    } else if (!data.offline.metadata().empty()) {
        server.Get("/api/v1/catalog", static_json(data.offline.metadata()));
    } else {
        server.Get("/api/v1/catalog", [](const Request&, Response& res) { res.status = 404; });
    }
    bind_provider_routes(server, data.provider.get(), origin);
    drafts.bind(server, origin, secret);
    server.Get("/api/v1/system", [&](const Request&, Response& res) {
        res.set_header("Cache-Control", "no-store");
        const auto view = connections.snapshot();
        res.set_content(system.describe(trayReady.load(), view, build_id().substr(0, 10)), json);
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
        if (body == "connect") {
            if (!launcher || !companionStop) { res.status = 503; return; }
            if (stopping || !connections.enqueue()) {
                res.status = 409;
                return;
            }
            res.status = 202;
            return;
        }
        if (body == "cancel-wait") {
            res.status = !stopping && companionStop && companionStop->cancel_wait() ? 204 : 409;
            return;
        }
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
    server.Get(R"(/api/v1/labels/(zh-CN|zh-TW|en|ja|ko))", [&](const Request& req, Response& res) {
        const auto path = index.parent_path() / "i18n" / (req.matches[1].str() + ".json");
        std::error_code ec;
        const auto length = std::filesystem::file_size(path, ec);
        if (ec || !length || length > 4 * 1024 * 1024 ||
            !std::filesystem::is_regular_file(std::filesystem::symlink_status(path, ec))) {
            res.status = 404;
            return;
        }
        std::ifstream input(path, std::ios::binary);
        std::string body(static_cast<size_t>(length), 0);
        if (!input.read(body.data(), length)) { res.status = 500; return; }
        respond_cached(req, res, body, json, entity_tag(body));
    });
    if (!data.presets.metadata().empty())
        server.Get("/api/v1/presets", static_json(data.presets.metadata()));
    if (!data.tactics.metadata().empty()) {
        server.Get("/api/v1/tactics", static_json(data.tactics.metadata()));
        server.Get(R"(/api/v1/tactics/([A-Za-z0-9_#-]+))", [&](const Request& req, Response& res) {
            auto body = data.tactics.detail(req.matches[1].str());
            if (body.empty()) res.status = 404;
            else cached(req, res, body, json);
        });
    }
    if (!data.previews.metadata().empty()) {
        server.Get("/api/v1/previews", static_json(data.previews.metadata()));
        server.Get(R"(/api/v1/previews/([A-Za-z0-9_#-]+))", [&](const Request& req, Response& res) {
            auto body = data.previews.detail(req.matches[1].str());
            if (body.empty()) res.status = 404;
            else cached(req, res, body, json);
        });
    }
    server.Get("/api/v1/stages", static_json(data.stages));
    server.Get("/api/v1/operators", static_json(data.operators));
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
    server.Get(R"(/api/v1/images/(branch_[a-z]+|class_[a-z]+|module_[a-z0-9]+-[a-z0-9]+|enemy_[a-zA-Z0-9_]+|char_[a-zA-Z0-9_]+|skill_icon_[a-zA-Z0-9_]+(?:\[[0-9]+\])?))",
               [&](const Request& r, Response& s) {
        const auto id = r.matches[1].str();
        const bool module_icon = id.starts_with("module_");
        const bool class_icon = id.starts_with("class_");
        const bool branch_icon = id.starts_with("branch_");
        if (!module_icon && !class_icon && !branch_icon && resources.filename() != "ArknightsGameResource") { s.status = 404; return; }
        auto file = branch_icon ? index.parent_path() / "branch-icons" / (id.substr(7) + ".png")
                  : class_icon ? index.parent_path() / "class-icons" / (id.substr(6) + ".png")
                  : module_icon ? index.parent_path() / "module-icons" / (id.substr(7) + ".png")
                  : id.starts_with("skill_icon_") ? resources / "skill" / (id + ".png")
                  : id.starts_with("enemy_") ? resources / "enemy" / (id + ".png")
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
        const bool badges = req.get_param_value("badge") == "1";
        // Leave three workers for short requests. New clients can accept a single
        // heartbeat instead of treating limited stream capacity as a disconnect.
        if (streams.fetch_add(1) >= 2) {
            --streams;
            if (req.get_param_value("fallback") == "1") {
                std::string body = indexChanged() ? R"({"changed":true)" : R"({"changed":false)";
                if (badges) body += std::string(R"(,"badge":")") + Tray::badge(trayState.load()).name + "\"";
                res.set_content(body + "}", json);
            } else {
                res.status = 429;
            }
            return;
        }
        const bool battle = data.provider && req.get_param_value("battle") == "1";
        res.set_chunked_content_provider(
            "text/event-stream",
            [&, battle, badges, previous = LauncherState::Unavailable, changed = false, ticks = 0](size_t offset, DataSink& sink) mutable {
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
                                  : "event: status\ndata: " + data.status + "\n\n";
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
                        const auto snapshot = data.provider->status();
                        if (!snapshot.empty() && snapshot.find_first_of("\r\n")==std::string::npos)
                            msg += "event: battle\ndata: " + snapshot + "\n\n";
                    } catch (...) { /* The client falls back to polling on stale data. */ }
                }
                if (!sink.write(msg.data(), msg.size())) {
                    return false;
                }
                touch();
                return true;
            },
            [&](bool) { --streams; });
    });
    server.Post("/api/v1/stop", [&](const Request& req, Response& res) {
        if (req.body.size() > 16384) { res.status = 413; return; }
        connections.close();
        if (closing) SetEvent(closing);
        quitRequested = true;
        res.status = 204;
        stopping = true;
    });
    std::thread listener([&] {
        server.listen_after_bind();
        connections.close();
        stopping = true;
    });
    int code = 0;
    bool transferring = false;
    auto handoffRequested = [&] {
        transferring = handoff && WaitForSingleObject(handoff, 0) == WAIT_OBJECT_0;
        return transferring;
    };
    try {
        server.wait_until_ready();
        if (!server.is_running() || !open(origin + "/#" + key)) {
            code = 3;
        }
        // A launch burst while loading the catalog is covered by the initial open.
        auto lastOpen = Clock::now();
        while (!code && !stopping) {
            if (handoffRequested()) break;
            const auto action = tray ? tray->pump() : Tray::Idle;
            if (tray) trayReady = tray->installed();
            if (action == Tray::Exit) {
                quitRequested = true;
                code = 0;
                break;
            }
            if (stopping || handoffRequested()) break;
            if (action == Tray::Connect && launcher) connections.enqueue();
            const bool start = launcher && connections.claim();
            if (launcher && (start || Clock::now() >= nextCheck)) {
                if (!start) {
                    publish(launcher(CompanionAction::Inspect));
                } else {
                    ConnectionBroker::Completion completion(connections);
                    if (stopping || quitRequested || !connections.dispatching()) break;
                    if (!companionStop || !companionStop->prepare()) {
                        publish({LauncherState::Failed, 0, ERROR_BUSY}, true);
                    } else {
                        if (stopping || quitRequested || !connections.dispatching() || handoffRequested()) break;
                        publish(launcher(CompanionAction::Enable), true);
                    }
                }
                nextCheck = Clock::now() + 1s;
            }
            if (action == Tray::OpenSystem) {
                touch();
                open(origin + "/?view=system#" + key);
                lastOpen = Clock::now();
            } else if (action == Tray::OpenPage ||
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
    connections.close();
    if (closing && code != -1) SetEvent(closing);
    stopping = true;
    server.stop();
    listener.join();
    if (companionStop && (!transferring || quitRequested)) companionStop->cancel();
    return code;
}

int serve(const std::filesystem::path& root, const Open& open, int idleSeconds) {
    StatusBroker status(root);
    return serve_impl(root, open, idleSeconds, status, nullptr, nullptr);
}

int serve_single(const std::filesystem::path& root, const Open& open, const wchar_t* eventName,
                 const Launcher& launcher, const std::function<bool()>& confirmUpdate) {
    const auto directory = runtime::directory_id(root);
    const auto& digest = build_id();
    const auto scope = std::wstring(eventName) + L".Update." + directory;
    const auto version = scope + L"." + std::wstring(digest.begin(), digest.end());
    const bool eligible = !directory.empty() && !digest.empty();
    const auto closingName = std::wstring(eventName) + L".Closing";
    std::optional<companion::HostLifetime> lifetime;
    ULONGLONG deadline = 0;
    for (;;) {
        // Release our activation handle before waiting for the former owner.
        if (deadline) {
            if (GetTickCount64() >= deadline) return 6;
            Sleep(100);
        }
        broker::ScopedHandle activation(CreateEventW(nullptr, FALSE, FALSE, eventName));
        const auto error = GetLastError();
        if (!activation.valid()) return 5;
        if (error == ERROR_ALREADY_EXISTS) {
            // Never send an activation to an owner draining HTTP workers.
            broker::ScopedHandle closing(OpenEventW(SYNCHRONIZE, FALSE, closingName.c_str()));
            if (closing.valid() && WaitForSingleObject(closing.get(), 0) == WAIT_OBJECT_0) {
                if (!deadline) deadline = GetTickCount64() + 12000;
                continue;
            }
            if (deadline) {
                broker::ScopedHandle same(OpenEventW(SYNCHRONIZE, FALSE, version.c_str()));
                if (same.valid()) return SetEvent(activation.get()) ? 0 : 5;
                continue;
            }
            broker::ScopedHandle current(OpenEventW(SYNCHRONIZE, FALSE, version.c_str()));
            if (eligible && !current.valid() && confirmUpdate) {
                broker::ScopedHandle request(OpenEventW(EVENT_MODIFY_STATE, FALSE, scope.c_str()));
                if (request.valid()) {
                    if (!confirmUpdate()) return SetEvent(activation.get()) ? 0 : 5;
                    if (launcher) {
                        lifetime.emplace(companion::stop_name(root));
                        if (!lifetime->valid()) return 5;
                    }
                    if (!SetEvent(request.get())) return 5;
                    deadline = GetTickCount64() + 12000;
                    continue;
                }
            }
            // Older builds and different runtime directories retain the old behavior.
            return SetEvent(activation.get()) ? 0 : 5;
        }
        broker::ScopedHandle marker(eligible ? CreateEventW(nullptr, TRUE, FALSE, version.c_str()) : nullptr);
        broker::ScopedHandle handoff(marker.valid() ? CreateEventW(nullptr, FALSE, FALSE, scope.c_str()) : nullptr);
        broker::ScopedHandle closing(CreateEventW(nullptr, TRUE, FALSE, closingName.c_str()));
        if (closing.valid()) ResetEvent(closing.get());
        // Preserve the same event across Web restarts and same-directory handoffs.
        companion::StopSignal companionStop(root);
        if (launcher) {
            if (!lifetime) lifetime.emplace(companion::stop_name(root));
            if (!lifetime->valid()) return 5;
            companionStop.prepare();
        }
        StatusBroker status(root);
        Tray tray(status);
        return serve_impl(root, open, 60, status, activation.get(), &tray, launcher,
                          handoff.valid() ? handoff.get() : nullptr, closing.valid() ? closing.get() : nullptr, &companionStop);
    }
}
} // namespace ark::web

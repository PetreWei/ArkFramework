# Workbench 8.9

See the [connection status guide](status-broker.md) for connection ownership, diagnostics and regression checks, and [privileged broker responsibilities](broker-privileges.md) for the elevation boundary.

## Build and runtime boundaries

The core preset has no JavaScript toolchain dependency. The web and browser presets build assets through Ninja when their inputs change. The public host never compiles a private provider. The optional provider exports `ark_workspace_open_v1` and returns a versioned function table. Workspace protocol 6 requires the host, Web client and provider to agree on slot semantics. The local packaging check runs the staged pair against a disposable empty database. A matching provider can decline to open when external data is missing. A mismatched provider triggers the incompatible workspace screen. Inputs are borrowed for one call, the host copies replies through a sink, and the provider destroys its context before the host unloads the library.

The SDK callback table is ABI 2. Metadata and frame structures keep their own versions. The render callback is a scheduling opportunity and cannot establish simulation time.

### Workbench management boundary

The Web entry point refuses elevated or unverifiable process tokens. One `ArkFramework.exe` distribution runs one unprivileged workbench process, one Windows tray icon and one loopback Web client. Choose **Authorize connection** in the header or tray. The tooltip and System page show whether to start or restart the game. Approve the Windows prompt before starting or restarting the game manually. Use **Quit workbench** in System or the tray to exit. System is the main management surface for connection status, errors, diagnostics, cancellation, plugin controls and settings. The tray also opens the workbench and displays status and offline notifications.

The tray submits a connection request directly to the same queue. Web requests from the header or System use the exact authenticated, same-origin `connect` command. The host loop owns the fixed launcher callback; the browser cannot supply an executable, arguments or a path. The host asks Windows for elevation with the `runas` verb for its own headless `--broker` mode. The UAC prompt is the explicit authorization. The elevated broker performs only the game-process watch and core load, runs without a console window or error dialog, and publishes its phase through shared memory. The host writes observed state and failure transitions to the runtime log. `ConnectionRequestQueue` owns the single request slot, availability checks and shutdown; `ConnectionStatus` remains an observation-only projection with failure history and no launcher callback. The Web service, SQLite provider and configuration writes never elevate. See [broker-privileges.md](broker-privileges.md).

### Plugin boundary

The standalone [SDK](plugin-sdk.md#standalone-sdk) exposes two headers through `Ark::PluginSDK`. Test plugins compile against that same restricted include directory. The SDK contract test checks Windows x64 layout and field offsets. The core owns the implementation and links MinHook in the native hook and frame paths. The plugin manager object library compiles independently of MinHook headers.

The manager validates safe DLL leaf names before consulting the host policy. The application supplies `permitted_plugin` and `open_plugin_control` at link time. The worker owns the control object and polls it after queued requests. If the worker exits with an exception, the manager rejects further requests and the core transitions to failed on its next health check. Neither function is part of the public SDK.

The core publishes PluginStatus2 for each runtime directory. Slot zero stays retired. Slots 1 and 2 retain the original built-in IDs. Additional slots grow in pages of 128 entries. IDs from 3 onward are allocated on first active observation and never recycled within a session. A core restart requires a fresh System snapshot. Upgrade the host and core together. The plugin ABI remains unchanged.

Review ABI and frame changes together with the runtime and fixture migration. The previous ABI included ImGui context and input callbacks. Existing ABI 1 plugins cannot consume the ABI 2 table. Browser features, application-specific services and release packaging can be reviewed separately.

## Runtime state

The host publishes a normalized `connection` object in the system response. The Web client uses its state and action flags for presentation. The host rechecks admission when a request arrives. Numeric launcher and phase fields remain available for diagnostics. Loopback routing policy lives in `http_server.h` and stream capacity and heartbeat handling live in `event_stream.h`.

The client owns subscriptions in `battleSubscription.ts`. Polls, streams and command replies share snapshot checks in `runtime.ts`. Streams can refresh the current instance and run only. A retry requires the original runtime, stage and run ID. An unconfirmed command locks further battle commands in that tab across reloads until the user acknowledges it with a connected runtime. A retry never resends a lost command automatically.

### Local trial clock and actions

The native owner callback advances at most one pending action before serving the workspace. Its deadline uses monotonic milliseconds. The optional field snapshot exposes `wallMs`, `frame` and `battleTime` (seconds at 30 simulation frames per second). The clock follows the simulation through speed changes and pause. A scene can be active at frame zero. `playable` indicates a positive frame and a known speed for this local field. It does not guarantee that a particular deployment or skill is legal.

Field data is sampled on demand. An owner callback shares a read-only detailed observation until a mutation invalidates it. A torn sample is discarded. Unit instance numbers are scoped to the field token. A card in the squad does not imply availability. Missing cooldown, cost, facing and placement permission are unknown. Static terrain and observed occupancy can rule out a tile but cannot authorize placement.

The Live hand uses the local player's deck. The formation stays in `members`. Each observed card carries a run-scoped `uid`, an operator or summon ID, visibility and hand membership, current DP cost, remaining redeployment seconds and the game's availability and readiness flags. Only entries with both `visible` and `inHand` are shown. The hand status distinguishes cooldown, insufficient DP, exhausted deployment slots, blocked, ready and unknown. An incomplete deck cannot authorize deployment. Match a deployed operator by `cardUid` when present. The optional facing ordinal uses clockwise order from north (0 up, 1 right, 2 down, 3 left).

A control can include the run ID alongside the runtime instance and field token. The response includes the most recent `actionResult` with its request ID. Clients must match the ID before consuming an outcome. An accepted step waits for a subsequent paused frame. If no confirmation arrives, the client locks commands for review. End completion requires return to the settled home scene. The scheduler and simulated operator actions are internal. The public API continues to expose start, end and live controls only.

## Local transport

A local message-mode Windows pipe is scoped by the canonical runtime directory. Protocol 1 messages carry a request ID and a monotonic deadline. A run uses its start request ID. End commands must match both the runtime instance and the queued or active run. Live controls carry the field token. The provider rejects concurrent requests on an occupied channel with `busy`. A busy pipe may be opened again before submission. The channel reuses one lazily allocated receive buffer with a 4 MiB limit. A lost response after submission leaves the outcome unconfirmed. The server has one client, bounded messages, overlapped I/O and explicit cancellation during shutdown.

Squad writes carry both the previous and proposed document, with a 40 KiB envelope and a 16 KiB limit per stored record. Other HTTP writes retain the 16 KiB limit.

## Boundaries

The single-instance EXE serves a loopback HTTP API and embeds a Vue 3 and TypeScript client built by Vite. Each tab owns four shallow reactive stores for the catalog, squad, session and preferences. The browser owns interaction. The optional provider implements `include/ark/workspace.h`. Routes in `src/web/provider_routes.h` expose squads, history and battle state. Operator training metadata travels with the catalog. The public build can read an offline catalog without a provider.

| State | Owner | Recovery |
|---|---|---|
| Stage and roster | Catalog and squad stores | Shared draft with revision checks |
| Page and map controls | Tab | Session storage and in-memory map state |
| Saved squads | Squad repository | `workspace.db` transactions |
| Settings | System | `workspace.ini` |
| Live state | Native session | Refresh snapshots without replaying commands |
| History | History repository | Original trial JSON and rebuildable SQLite index |

System status uses the read-only connection status projection and shared memory. The provider handles live queries. Only reads are cached. Before sending an operation the tab records an unconfirmed marker without storing its contents. A timeout or lost response requires checking the state before another action. System owns connection start, cancellation, error history and the shared log view.

## Startup and localization

`contract.ts` validates status, stage and operator responses and checks HTTP and provider versions before populating stores. `web_host.py` can feed real responses to `web_contract.mjs` with Node.js. `stores.ts` separates catalog, squad, preferences and session. Controllers import their own dependencies. Rule tests check for cycles.

`startup.ts` fetches available catalog metadata and slots concurrently. Metadata can enrich classification, zones, names, variants and preset flags. Invalid training leaves the basic index available. Slot failures disable storage independently.

`i18n.ts` resolves interface labels and `localize.ts` builds display records from the original catalog. Locale packs are keyed by stable IDs. English or identifiers cover missing regional data. A generation counter discards late responses. Sorting and filtering operate on display records. Drafts, saves and provider calls retain canonical IDs.

## Requests and caches

- At most two of five workers handle SSE. When streams are full, `GET /api/v1/events?fallback=1` supplies a non-cacheable heartbeat. Clients retry negotiation after five seconds. Legacy clients receive 429. A stream with no complete frame for 15 seconds is cancelled. Backoff tops out at eight seconds. A 401 or 403 ends the listener.
- A visible tab schedules the next poll after the previous request finishes. Hiding cancels its timer. Returning refreshes state. A tab coalesces stage detail requests and retains eight entries.
- Image requests share paths with a two-request concurrency limit. Detached queued targets are skipped. Least recently used object URLs are released at 110 images or 16 MiB of compressed blobs. Decoding and visible textures use additional memory.
- Stage, operator and offline catalog ETags are prepared at startup. Other dynamic responses use content hashes. `status.catalog` signals data availability. `status.details` identifies the companion provider. Public data comes from `catalog-v1` beside the index.
- Active visible Live tabs request `battle=1` on the same SSE slots. Read-only snapshots arrive roughly every 300 ms. After 1.2 seconds without valid data for the same instance, polling resumes. Hiding the page, sending an action or leaving Live suspends the subscription.

## Storage and analysis

The companion provider uses Windows `winsqlite3.dll`. Schema 3 stores squads A–Z in one table with a slot constraint of 1–26. The first access upgrades schema 1 or 2 in one transaction, preserving raw bodies in that range and discarding higher slots. Failed upgrades roll back. Fresh databases start empty.

The API returns 26 entries and checks the expected value on each write. A null entry is available. A false entry is reserved because its stored body is damaged. Allocation skips reserved slots. An edit during a metadata write waits for that write, and a stale completion cannot reset a newer local edit. Names, notes, tags and favorites remain local. Catalog reads use ETags and squad reads disable caching.

`GET /api/v1/history` returns the newest 50 records. Append `/50` for the next page or filter with `stage` by full ID. `history-index.db` tracks filename, modification time and size. A directory change notification invalidates the index. The next query reconciles it. Unchanged pages query SQLite directly. Reconciliation also runs on the first query after 30 seconds and on every query if notifications are unavailable. JSON is the fallback. When replacing files without changing size or modification time, stop the service and move the old index aside. Compute counts and estimates at display time.

`series` stores team damage by second and `operatorSeries` stores sparse per-operator buckets. Timeline entries contain game seconds, cost, life, counted kills and counted leaks. Negative values mean missing data. Beyond 1,800 points, 6,000 operator buckets or 64 sources, `timelineTruncated` suppresses incomplete individual curves. Older snapshots display available fields only.

## Regression and rollback

Run `cmake --preset browser`, `cmake --build --preset browser` and `ctest --preset browser`. The public offline test covers inheritance, conditional branches, caching and size limits. Use an isolated preview for browser tests. Start with 0-1, Bagpipe in slot one, a matching draft and an empty second slot. Run the tab, storage, analysis, draft, session and intel checks in `tests/web_*.browser.js`. Use fresh fixtures for startup failures and navigation. The locales test also requires the five packs from the [workbench guide](browser.md#language-packs).

Keep private providers, plugins, records and personal squads out of public releases. Restore a matching database backup before reverting the provider. The local `rollback/web-8.7-verified` tags identify the 1-7 baseline. Use matching source tags across both repositories. The earlier `rollback/web-8.3.0` reads legacy JSON only. Export newer slots before downgrading. Draft version 1 remains compatible with optional old mode and panel fields. Install the ABI 2 core and plugins together. The companion DLL belongs beside the EXE.


### Optional integration tests

Configure a browser build with `-DARK_TEST_COMPANION=<absolute DLL path>` to stage the companion next to an isolated copy of the test host. The public host remains separate. With the local game tables present this enables `workspace_mock`. Add `-DARK_BROWSER_TEST_DATA=<indexed data directory>` and install Playwright with Chromium to run `ctest -L browser`. Set `ARK_CHROMIUM` for a non-default executable. Each scenario uses a disposable workspace. The tests cover retry, formation capacity, trial settings and map planning.

## Module boundaries in 8.9

System identifies other plugins by file key. Disk inventory alone confers no control privileges. Only the core owns the mapping from command IDs to plugin files. Commands carry the current PID, numeric slot and action. The worker never reads a path from the browser or the shared name table. Unregistered, excess and unsupported entries cannot receive commands.

| Key | Display name | Existing file | Management slot |
| --- | --- | --- | --- |
| `ark.operation` | Operation | `ArkOperation.dll` | 1 |
| `ark.analytics` | Analytics | `ArkAnalytics.dll` | 2 |

The workbench loads an optional Operation provider from `ArkWorkspace.dll`. The provider table in `include/ark/provider_api.h` defines the lifetime and callback shape. The operation contract in `include/ark/workspace.h` binds the query IDs and protocol version. The export remains `ark_workspace_open_v1`. Existing data directories, storage keys, wire fields and service names remain valid.

Analytics builds from a sibling checkout, independently or through ARK_ANALYTICS_SOURCE. With the MSVC environment active, run `cmake -S ../ArkAnalytics -B build/analytics -G Ninja -DCMAKE_BUILD_TYPE=Release` and `cmake --build build/analytics`. This build uses the public checkout's headers and shared plugin sources. It requires no Operation sources.

## Session ownership and statistics

Operation owns its endpoint, configuration, catalog, action scheduler and live metrics. Commands receive the session context explicitly. The native callback boundary owns the context for the module lifetime. Closing the endpoint invalidates its cached identity. Analytics owns the event history and meter in one backend. It releases both after callbacks drain and capture stops.

The shared BattleStats model accepts events once by sequence and returns the applied kind and amount. Operation builds the HUD and history series from these results. Analytics sorts rows only when exporting a completed battle. The two consumers have independent cursors so reading a live snapshot never consumes events needed for export.

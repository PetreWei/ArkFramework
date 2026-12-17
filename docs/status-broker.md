# Connection status · 8.9.0

## Current scope

The in-process connection status projection runs in the ordinary, unprivileged Web host. It supplies read-only connection diagnostics to the Windows tray and the System page. Choose **Authorize connection** in the header or tray. The tooltip and System page show whether to start or restart the game. Approve the Windows prompt before starting or restarting the game manually. Use **Quit workbench** in System or the tray to exit. System is the main management surface for a managed game connection: it shows status, errors and the shared runtime log, requests the fixed elevated game broker, and cancels a managed wait. The tray also opens the workbench. No service, new dependency, database migration or Windows Service is required.

See [privileged broker responsibilities](broker-privileges.md) for the separate elevated boundary.

## Ownership

- [Connection state](../src/web/connection_state.h) contains the numeric states, observations and notification deduplication. The observed game PID stays local to notification handling.
- [ConnectionStatus](../src/web/connection_status.h) combines the host observation with live session status, ownership and failure history. Its header has no dependency on the host callback interface. A short lock serializes updates and snapshot reads. No UI work occurs under this lock. It remains a read-only projection: it has no launcher callback, command channel, request queue or elevation capability. Its only mutations store observations and failure history reported by the host.
- [ConnectionRequestQueue](../src/web/connection_request_queue.h) owns the single workbench-side request slot. It validates availability against a status snapshot, lets the host loop claim one queued start, completes the attempt after the launcher returns, and closes to discard unclaimed requests and block new ones during shutdown. It has no launcher callback and performs no elevation.
- [Host](../src/web/host.cpp) owns one connection status projection and one connection request queue per workbench process and passes the published state to the tray. Opening the tray menu reads a snapshot without dispatching another inspection. The host loop is the only owner of the `ConnectionController` callback. The authenticated same-origin `POST /api/v1/system` handler accepts the exact body `connect` only when the connection request queue accepts it, queues one request, and lets the host loop start the fixed elevated broker. It never passes browser data to the process launcher. The Windows UAC prompt is the explicit authorization step. The host writes observed state and failure transitions to `logs/ArkFramework.log` with its own PID.
- [System](../src/web/system.h) reports the snapshot through authenticated GET requests. Cancellation remains a separate same-origin request that checks live ownership and waiting state. External sessions are excluded from managed cancellation.
- [System.vue](../src/web/ui/System.vue) shows connection state, the last observed failure, the session owner and cancellation. The shared header provides **Authorize connection**. [diagnostics.ts](../src/web/ui/diagnostics.ts) builds a local text report from a field allowlist. Raw log export remains a separate user action.
- [Tray](../src/web/tray.h) owns one icon, the status tooltip, the offline-game notification, the workbench/System links and Quit. It no longer repeats connection commands or status menu items.

HTTP 202 means the request is queued. While queued or dispatching, the System snapshot reports Starting unless a live phase takes priority. A successful shell return starts a five-second observation window in the host launcher. When Windows supplies a process handle, the host checks for an early exit and reports its nonzero exit code. The host releases the handle after startup, exit or timeout. A Starting phase alone does not end the observation window. An unacknowledged request with no observed exit still reports ERROR_TIMEOUT. Subsequent inspections report current state independently from failure history.

## Managed session

The host launches its own executable elevated with the fixed `--broker` arguments after a tray connection command or an authenticated Web request. The headless game broker has no console window and never opens an error dialog. It publishes the phase to existing shared memory and observes the one-way stop event. It does not write files; the unprivileged Web host appends observed state changes to `logs/ArkFramework.log`. Polling can miss short intermediate states. System reads those status lines and the last failure in the same place as core diagnostics. A workbench-managed session is identified as **Workbench** in System. External sessions cannot be cancelled from this workbench.

The System endpoint reads pending state and connection status under the same request lock. Historical failures do not set the severity of a later waiting or loading log entry. An explicit failed attempt still writes a fresh record even if the previous attempt had the same code.

## Failure semantics

The existing phase, launchFailed and launchError fields still describe the publisher. The optional lastFailure field is null or an object with code and observedAtMs. The timestamp is UTC Unix milliseconds when the host first saw the failure. Zero is a valid error code when Windows supplied no further detail. A failed launch attempt before a session exists, such as a denied UAC prompt, is recorded by the host loop once per explicit attempt; polling the same observation does not advance its timestamp.

The host retains only one observation in memory. The record survives loss of the publisher in the same process. A successful connection clears it. A new workbench process starts with no history. A failure that starts and ends entirely between observations can be missed. Two identical failures without an observed transition can be indistinguishable for a live publisher; each new explicit launch attempt is a distinct observation.

## Verification

Build ArkFrameworkApp, web_host_tests and workspace_fixture using the repository Windows build instructions. Rebuild workspace_fixture after UI changes so the browser tests use the updated executable. From the configured build directory run

```powershell
ctest --output-on-failure -R '^(web_rules|web_transport|app_modes|web_runtime|runtime_layout|web_host|web_single|web_connect|browser_connection|browser_settings)$'
```

`web_connect` covers the authenticated `connect` command, same-origin checks, a failed launch attempt, stable failure timestamps, retry success, rejection of duplicate or already-connected requests, and host-side logging. The `web_single` fixtures cover the connection status projection, connection request queue admission and shutdown, owner separation, cancellation, publisher exit, timestamp stability and recovery. `browser_connection` checks the historical label, current state, UTC export, Setup guide, action feedback and recovery without sending game commands.

## Remaining acceptance checks

- On Windows, verify notification delivery under the current notification settings and confirm that opening System leaves an existing editor intact.
- On Windows, confirm that System's **Authorize connection** shows one UAC prompt, produces no console window or dialog, reports a declined prompt as a Windows error, and writes observed state changes to the System log viewer.
- Compare the installed build identifier in System with the deployed executable after switching versions. A running process can still serve the previous build.
- Keep test reports local. The regression suite uses disposable workspaces and does not verify a live game session or a Windows consent prompt.

# Status broker handover · 8.9.0

## Current scope

The in-process status broker runs in the ordinary Web host. It supplies read-only diagnostics to the Windows tray and System page. It does not replace the separate Loader. The existing manual approval flow and diagnostic window remain. No service, new dependency, new privileged endpoint or database migration is required.

## Ownership

- [Connection state](../src/web/connection_state.h) contains the numeric states, observations and notification deduplication. The observed game PID stays local to notification handling.
- [StatusBroker](../src/web/status_broker.h) combines the host observation with live session status and ownership. Its header has no dependency on the host callback interface. A short lock serializes updates and snapshot reads. No UI work occurs under this lock.
- [Host](../src/web/host.cpp) owns one broker per workbench instance across Web service restarts. It passes the published state to the tray. Opening the menu reads a snapshot without dispatching another inspection.
- [System](../src/web/system.h) reports the snapshot through authenticated GET requests. Cancellation remains a separate operation that checks live ownership and waiting state. Standalone sessions are excluded.
- [System.vue](../src/web/ui/System.vue) shows current connection state separately from the last observed failure. [diagnostics.ts](../src/web/ui/diagnostics.ts) builds a local text report from a field allowlist. Raw log export remains a separate user action.

## Failure semantics

The existing phase, launchFailed and launchError fields still describe the publisher. The optional lastFailure field is null or an object with code and observedAtMs. The timestamp is UTC Unix milliseconds when the host first saw the failure. Zero is a valid error code when Windows supplied no further detail.

The host retains only one observation in memory. Polling the same failure does not advance its timestamp. The record survives loss of the publisher and Web service restart in the same process. A successful connection clears it. A new workbench process starts with no history. A failure that starts and ends entirely between observations can be missed. Two identical failures without an observed transition can be indistinguishable.

## Verification

Build ArkFrameworkApp and web_host_tests using the repository Windows build instructions. Use a compatible workspace provider for integration tests. From the configured build directory run

```powershell
ctest --output-on-failure -R '^(web_rules|web_transport|app_modes|web_host|web_single|browser_connection|browser_settings)$'
```

The web_single fixtures cover owner separation, cancellation, publisher exit, timestamp stability and recovery. The browser_connection fixture checks the historical label, current state, UTC export and recovery without sending game commands.

## Remaining acceptance checks

- On Windows, verify notification delivery under the current notification settings and confirm that opening System leaves an existing editor intact.
- Compare the installed build identifier in System with the deployed executable after switching versions. A running process can still serve the previous build.
- Keep test reports local. The regression suite uses disposable workspaces and does not verify a live game session or a Windows consent prompt.

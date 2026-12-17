# Privileged game broker boundary · 8.9.0

The distribution still contains one `ArkFramework.exe`. The ordinary process runs the Web workbench, the tray icon, SQLite access and configuration management without elevation. A separate elevated instance of the same executable is used only as a headless game-injection broker for a workbench-managed session.

## Managed broker

The workbench host starts its own executable with the fixed arguments:

```text
ArkFramework.exe --broker
```

Restart any older running workbench before requesting a connection. The broker runs in the user's Windows session with the token approved at the UAC prompt. Its responsibilities are limited to:

- Wait for a new `Arknights.exe` process in the current Windows session that was created after the watcher was armed.
- Verify the process identity (image name, PID reuse protection and creation time) before acting on it.
- Open the game process and load `ArkFramework.dll` from the runtime directory using ordinary Windows loading: `LoadLibraryExW` on a remote thread, with no manual mapping, driver, service or executable patch.
- Wait for the loaded core's Ready/Failed events, mirror the published connection phase and wait for the game process to exit.
- Observe the one-way stop event created by the Web host so a managed wait or follow session can end without closing the game.

The broker is strictly headless. It allocates no console, opens no error dialog, waits for no key press and writes no log file. Its source is [game_broker.cpp](../src/broker/game_broker.cpp). The Web host writes observed state and failure transitions to `runtime/logs/ArkFramework.log` with its own PID and severity; short intermediate broker phases can be missed by the host's polling.

The elevated process does not run an HTTP listener, open the workspace database, read or write `workspace.ini`, scan plugin policy, execute browser-supplied paths or accept arbitrary command-line arguments from the browser. It receives the fixed broker arguments and locates its runtime directory from its own executable path.

## Authorization and control

The unprivileged host submits the elevated broker only from the host loop after the user chooses **Authorize connection** in the tray or the authenticated, same-origin `POST /api/v1/system` request accepts the exact `connect` body. The [ConnectionRequestQueue](../src/web/connection_request_queue.h) keeps one request slot, validates availability against the read-only status snapshot and closes during shutdown so a queued request cannot dispatch. The shared header, including on System, offers **Authorize connection**. The browser cannot choose an executable, arguments, working directory or platform. The host calls its own fixed broker entry point with Windows' `runas` verb; the Windows UAC prompt is the explicit authorization step. If the user declines or the shell cannot start the broker, the host records the Windows error code and System shows it with the other connection diagnostics.

The Web host and workspace check refuse to start with an elevated token or if token inspection fails. Launch the workbench normally from a standard Windows session. Plugin load, unload and reload requests use the existing shared-memory control channel and do not require elevation. [ConnectionStatus](../src/web/connection_status.h) reads shared-memory status and failure observations; it has no command, launch or elevation capability. Cancellation is a same-origin authenticated `cancel-wait` request that rechecks live ownership and waiting phase before signalling the stop event; it does not require elevation.

The System page shows the session owner. A workbench-managed session belongs to the workbench and can be cancelled from System or by quitting the workbench. It has no console window.

## Owner lifetime

A workbench holds a runtime-scoped lifetime marker. A confirmed replacement holds a reference before requesting handoff. Other shutdown paths signal cancellation. If the host crashes, the session checks for loss of the marker every 200 ms and requests cooperative cancellation. An operation already in progress can take longer to return. The marker is a liveness hint, not a credential. Windows consent and HTTP authorization remain separate.

## Verification limits

The automated tests cover the host command authorization, host-loop dispatch, connection-broker admission and shutdown, failure retention, cancellation ownership, status projection and host-side status logging without opening a live game session or a UAC prompt. A release check cannot approve consent on the user's behalf. On Windows, a manual check should confirm that System's **Authorize connection** action shows the UAC prompt, that a managed session has no console window or error dialog, and that observed state changes appear in System's log viewer.

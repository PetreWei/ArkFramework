# Privileged loader boundary · 8.9.0

The distribution still contains one `ArkFramework.exe`. The ordinary process runs the Web workbench, the tray icon, SQLite access and configuration management without elevation. A separate, short-lived elevated instance of the same executable is used only to load the core into a game process.

## What runs elevated

The elevated instance is started as:

```text
ArkFramework.exe --loader --managed
```

It runs in the user's Windows session with the token approved at the UAC prompt. Its responsibilities are limited to:

- Wait for a new `Arknights.exe` process in the current Windows session that was created after the watcher was armed.
- Verify the process identity (image name, PID reuse protection and creation time) before acting on it.
- Open the game process and load `ArkFramework.dll` from the runtime directory using ordinary Windows loading. The managed path uses `LoadLibraryExW` on a remote thread; the standalone developer path can also use the window hook and `ArkBootstrap.dll`. There is no manual mapping, driver, service or executable patch.
- Wait for the loaded core's Ready/Failed events, mirror the published connection phase and wait for the game process to exit.
- Observe the one-way stop event created by the Web host so a managed wait or follow session can end without closing the game.
- Append session status lines with the process ID and severity to `runtime/logs/ArkFramework.log`.

The elevated process does not run an HTTP listener, open the workspace database, read or write `workspace.ini`, scan plugin policy, execute browser-supplied paths or accept arbitrary command-line arguments from the browser. It receives the fixed `--loader --managed` arguments and locates its runtime directory from its own executable path.

## Authorization and control

The unprivileged host submits the elevated instance only from the host loop after it receives the exact `connect` body on the authenticated, same-origin `POST /api/v1/system` endpoint. The browser selects the action in **System**. It cannot choose an executable, arguments, working directory or platform. The host calls its own fixed loader entry point with Windows' `runas` verb; the Windows UAC prompt is the explicit authorization step. If the user declines or the shell cannot start the loader, the host records the Windows error code and System shows it with the other connection diagnostics.

The Web host, SQLite provider and configuration writes remain unprivileged. Plugin load, unload and reload requests use the existing shared-memory control channel and do not require elevation. Status changes are read from shared memory by `StatusBroker`; it has no command, launch or elevation capability. Cancellation is a same-origin authenticated `cancel-wait` request that rechecks live ownership and waiting phase before signalling the stop event; it does not require elevation.

The System page shows the session owner. A workbench-managed session belongs to the workbench and can be cancelled from System or by quitting the workbench. It has no console window.

## Standalone developer diagnostics

`ArkFramework.exe --loader` without `--managed` remains a developer diagnostic path. It keeps its console session for direct use and is not owned by the workbench. System shows it as a separate session and does not cancel it; close its window to stop waiting. It is not installed as a separate executable and is not part of routine workbench use. The optional `ArkFrameworkLoader.exe` target is likewise a build-tree developer tool, not a release artifact.

## Verification limits

The automated tests cover the host command authorization, host-loop dispatch, failure retention, cancellation ownership, status projection and headless status logging without opening a live game session or a UAC prompt. A release check cannot approve consent on the user's behalf. On Windows, a manual check should confirm that System's **Enable game connection** action shows the UAC prompt, that a managed session has no console window, and that its status lines appear in System's log viewer.

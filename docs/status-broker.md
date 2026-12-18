# Connection checklist

1. Launch the workbench and open **System**.
2. Choose **Authorize connection** in the workbench or tray and confirm the Windows elevation prompt.
3. Wait for the broker to report that it is waiting for the game. Start the game normally and sign in.
4. Keep the game restored and wait for a ready session before starting a trial.

Authorization starts monitoring. It does not start the game. If the game was already running and the broker is waiting for a new launch, restart the game once monitoring is active.

## Diagnose a blocked session

| Symptom | Action |
| --- | --- |
| Authorization declined | Retry when ready to approve the Windows prompt. |
| Waiting for launch | Start the game or use **Stop waiting** if this host owns the wait. |
| Game minimized | Restore the game so native updates resume. |
| Stale status | Check the current process and last update time in System. A previous failure may remain visible after recovery. |
| Operation unavailable | Check the provider and native plugin versions against the [contracts](architecture.md#version-boundaries). |
| Edit timed out | Refresh the current state before retrying. The edit may already have reached the game. |
| Home visible but start unavailable | Keep the home page stable. Recovery requires 30 frames and three seconds with gaps no longer than 500 ms. |

For a failure report, include the build version, current phase, timestamp and relevant host log lines. Omit session credentials, local data and unrelated log entries.

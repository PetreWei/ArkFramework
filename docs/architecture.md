# Runtime architecture

The workbench host, elevated broker and game run in separate processes. The browser connects to the local workbench over loopback HTTP.

![ArkFramework runtime processes, plugin boundaries and data flow](architecture.svg)

The diagram shows a full local installation. ArkOperation supplies both the workbench provider and the native operation plugin. ArkAnalytics supplies the event producer and CSV exporter. The public framework builds independently of both repositories.

## Source layout

- [sdk](../sdk/) exposes the plugin ABI. First-party builds use [framework.cmake](../cmake/framework.cmake) for shared contracts, runtime headers and optional resource services.
- [src](../src/) contains the native host and core. The HTTP service lives in [src/web](../src/web/) and shared process state lives in [src/runtime](../src/runtime/).
- [ui](../ui/) contains the browser application and its embedding step. Operation features are grouped by stage, squad, map and intelligence.
- [tests](../tests/) groups tests by component. [tools](../tools/) groups catalog generation, resource preparation, audits and release packaging.

## Ownership

- The host owns the tray, browser session, HTTP authorization and connection requests. The [broker](#broker-privileges) handles elevated startup only.
- The [core](../src/core/plugin_manager.h) owns plugin lifetimes, dependency ordering, callback dispatch and service leases. The [application policy](../src/app/plugin_policy.h) assigns management identities.
- The provider owns catalog queries, saved squads and history reads. The host invokes its [versioned function table](../include/ark/workspace.h) and copies responses before returning them to the browser.
- The operation plugin owns one native session, including its endpoint, page state, observation caches and current trial. Analytics owns event history and export state for its own lifetime.

## Request and result flow

The workbench sends edits through the provider. The native owner thread validates the session and applies commands. A busy pipe can be retried before transmission. A timeout after submission leaves the result uncertain. Refresh status before issuing another edit.

Both readers use [BattleStats](../include/ark/damage_stats.h) to classify accepted events and reject duplicate sequences. Independent cursors let live charts and CSV export advance at different rates. A confirmed battle end can produce history while the previous page is still loading. The next launch waits for a stable page.

## Live unit state

The operation plugin reads the current state ID separately from skill activity and effect flags. An operator with an active skill can still be idle or attacking. The UI uses separate character and enemy mappings and displays unknown IDs numerically. Each trial retains the latest 64 observations in memory, ordered by sequence number. The local trial owner observes unit state, skill activity and blocking on distinct simulation frames without a browser. Identity changes trigger reconciliation, with a full check at least every six observed simulation frames for effects, hand and terrain. Damage and healing continue through the analytics event service. Sampled changes can miss transitions within one callback interval. Trial changes and frame rewinds clear the stream. The frame marks the first observation of the new state. While an enemy is unbalanced or falling, the stream records observed tile changes without interpolating intermediate cells. Departure shows the last nonnegative state and the last sampled tile, which may come from different frames. A hole marker describes terrain only. Short transitions can fall between samples, and a missing unit alone does not establish a death or fall.

Enemies retain up to 12 measured foot positions per instance, including the last samples on departure. Live uses map coordinates for the marker when they agree with the occupied tile. The tile remains authoritative for placement and blocking. Measured speed uses distance traveled over consecutive simulation frames. The trail breaks at missing frames, invalid points or jumps over one tile per frame. Last positions alone do not establish the cause of removal.

The Live page opts into section deltas over SSE. Each connection gets its own full baseline and periodic refreshes. Intermediate updates can reference unchanged tiles, cards, units and events from that baseline. The client rejects mismatched trials or stale baselines and reconnects. Commands and ordinary status reads still return full snapshots.

For mechanics and data, start with the [PRTS mechanics index](https://prts.wiki/w/%E6%A8%A1%E6%9D%BF:%E6%9C%BA%E5%88%B6%E4%B8%8E%E6%95%B0%E6%8D%AE%E5%AF%BC%E8%88%AA). Check [state machines](https://prts.wiki/w/%E7%8A%B6%E6%80%81%E6%9C%BA) and [abnormal effects](https://prts.wiki/w/%E5%BC%82%E5%B8%B8%E6%95%88%E6%9E%9C) separately. Verify version-sensitive mappings against local trials.

## Version boundaries

| Boundary | Contract | Upgrade together |
| --- | --- | --- |
| Native plugin | ABI 2, frame version 0 | Core and plugins |
| Operation provider | Protocol 6 | Host, UI and provider |
| Management | PluginStatus2 | Host and core |

Slot zero is reserved. Operation and Analytics use IDs 1 and 2. Other active plugins receive session-local IDs in pages of 128. The core retains its own filename mapping. Restarting the core invalidates the previous inventory. See [plugin management](plugin-sdk.md#management).

## Broker privileges

The browser and workbench host run with ordinary user privileges. Only the connection broker requests elevation. See [first connection](../README.md#connect-and-run-a-trial).

The host accepts an authenticated, same-origin connection request and queues it for the host loop. The tray uses the same admission rules. A pending request occupies the connection slot, preventing duplicate launches.

The host chooses its own executable and fixed `--broker` mode. Browser requests cannot select a program, supply arguments or grant elevation. Windows presents the consent prompt. The host records launch failures, including declined consent, for inspection in System.

### Lifetime

The headless broker monitors game startup and publishes connection phases. The host logs transitions. The broker checks the host lifetime marker and stop signal while waiting. Only the owning session can cancel its wait. Closing a browser tab leaves the tray host running.

### Interactive acceptance

On Windows, decline one request and confirm that System reports the failure. Retry, approve once and check that no broker console appears. Cancel a pending wait, authorize again and start the game. Confirm the state advances in System. Quit the host during a separate pending wait and verify the broker exits. Automated fixtures cannot validate the Windows consent UI.

## Connection troubleshooting

| Symptom | Action |
| --- | --- |
| Authorization declined | Retry when ready to approve the Windows prompt. |
| Waiting for launch | Start the game or use **Stop waiting** if this host owns the wait. |
| Game minimized | Restore the game so native updates resume. |
| Stale status | Check the current process and last update time in System. A previous failure may remain visible after recovery. |
| Operation unavailable | Check the provider and native plugin versions against the [contracts](#version-boundaries). |
| Edit timed out | Refresh the current state before retrying. The edit may already have reached the game. |
| Home visible but start unavailable | Keep the home page stable. Recovery requires 30 frames and three seconds with gaps no longer than 500 ms. |

For a failure report, include the build version, current phase, timestamp and relevant host log lines. Omit session credentials, local data and unrelated log entries.

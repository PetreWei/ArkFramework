# Runtime architecture

The workbench host, elevated broker and game run in separate processes. The browser connects to the local workbench over loopback HTTP.

```mermaid
flowchart TB
  UI[Browser] <-->|Local HTTP| Host
  subgraph Workbench["ArkFramework.exe · standard user"]
    Host[Web host and tray] <-->|Provider API| Provider[ArkWorkspace.dll]
  end
  Host -->|User consent| Broker["ArkFramework.exe --broker"]
  Broker -->|Startup| Core
  Host <-->|PluginStatus2| Core
  subgraph Game["Game process"]
    Core[ArkFramework.dll] --> Op[ArkOperation.dll]
    Core --> Stats[ArkAnalytics.dll]
    Stats -->|Battle events via core| Op
  end
  Provider <-->|Named pipe| Op
  Provider <--> Store[(Local catalog and squads)]
  Op --> Records[Trial history]
  Records --> Provider
  Stats --> CSV[CSV reports]
```

The diagram shows a full local installation. ArkOperation supplies both the workbench provider and the native operation plugin. ArkAnalytics supplies the event producer and CSV exporter. The public framework builds independently of both repositories.

## Ownership

- The host owns the tray, browser session, HTTP authorization and connection requests. The [broker](broker-privileges.md) handles elevated startup only.
- The [core](../src/core/plugin_manager.h) owns plugin lifetimes, dependency ordering, callback dispatch and service leases. The [application policy](../src/app/plugin_policy.h) assigns management identities.
- The provider owns catalog queries, saved squads and history reads. The host invokes its [versioned function table](../include/ark/workspace.h) and copies responses before returning them to the browser.
- The operation plugin owns one native session, including its endpoint, page state, observation caches and current trial. Analytics owns event history and export state for its own lifetime.

## Request and result flow

The workbench sends edits through the provider. The native owner thread validates the session and applies commands. A busy pipe can be retried before transmission. A timeout after submission leaves the result uncertain. Refresh status before issuing another edit.

Both readers use [BattleStats](../include/ark/damage_stats.h) to classify accepted events and reject duplicate sequences. Independent cursors let live charts and CSV export advance at different rates. A confirmed battle end can produce history while the previous page is still loading. The next launch waits for a stable page.

## Version boundaries

| Boundary | Contract | Upgrade together |
| --- | --- | --- |
| Native plugin | ABI 2, frame version 0 | Core and plugins |
| Operation provider | Protocol 6 | Host, UI and provider |
| Management | PluginStatus2 | Host and core |

Slot zero is reserved. Operation and Analytics use IDs 1 and 2. Other active plugins receive session-local IDs in pages of 128. The core retains its own filename mapping. Restarting the core invalidates the previous inventory. See [plugin management](plugin-sdk.md#management).

The [archived audit](archive/audit-8.9.0.md) describes the system before this refactor.

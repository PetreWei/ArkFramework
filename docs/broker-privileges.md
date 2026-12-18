# Broker privileges

The browser and workbench host run with ordinary user privileges. Only the connection broker requests elevation. The [connection checklist](status-broker.md) covers the user flow.

## Request boundary

The host accepts an authenticated, same-origin connection request and queues it for the host loop. The tray uses the same admission rules. A pending request occupies the connection slot, preventing duplicate launches.

The host chooses its own executable and fixed `--broker` mode. Browser requests cannot select a program, supply arguments or grant elevation. Windows presents the consent prompt. The host records launch failures, including declined consent, for inspection in System.

## Lifetime

The headless broker monitors game startup and publishes connection phases. The host logs transitions. The broker checks the host lifetime marker and stop signal while waiting. Only the owning session can cancel its wait. Closing a browser tab leaves the tray host running.

## Interactive acceptance

On Windows, decline one request and confirm that System reports the failure. Retry, approve once and check that no broker console appears. Cancel a pending wait, authorize again and start the game. Confirm the state advances in System. Quit the host during a separate pending wait and verify the broker exits. Automated fixtures cannot validate the Windows consent UI.

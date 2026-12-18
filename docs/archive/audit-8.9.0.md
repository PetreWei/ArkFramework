# 8.9.0 architecture review

Reviewed framework 8c77c57 and local companion 16da598 on 2026-12-17.
Scope covers lifecycle, communication, storage, UI state and packaging. This review records the pre-refactor baseline. See the [current architecture](../architecture.md) for the follow-up changes.

## P0 - prevent a lost squad edit

Reproduced with the shipped TypeScript functions and a delayed mock save.
In `src/web/ui/squads.ts:121-141,165-199`, create B while A is active,
hold B's response, edit A, allow the autosave microtask to run, then release B.
Only slot 2 was sent. A stayed unchanged, B became active with an empty team
and the unsaved flag was false. Repeating with rename left the edit unsaved.
The writer drops its pending snapshot when another operation owns savingSlot.
The reset after creation also clears the current draft. The editor still
accepts changes during the request.

Keep autosaves tied to the slot and revision that produced them. Serialize
metadata and formation writes through one owner. For operations that replace
the active team, temporarily disable edits or check the revision before reset.
Test delayed create, delete and rename with a concurrent edit. Require either
a saved edit in A or an explicit retained draft. Never transfer it to B.

## P1 - reliability and interface contracts

- **Corrupt slot allocation, reproduced.** The companion's SquadRepository
  returns null for an unreadable row but rejects writes to it. In
  `src/web/ui/squads.ts:102,186-190`, a damaged B with C free made two new
  squad attempts target B twice. Distinguish reserved slots from empty ones.
  Test allocation of C, preservation of B and an all-reserved database.
- **Mixed builds, reproduced at the contract boundary.** Both revisions
  advertise workspace version 5 in `include/ark/workspace.h:8`. A version 5
  handshake passed parseIndex. Five empty slots from the previous layout
  failed slotList in `src/web/ui/startup.ts:76-80`. A fixed 26 passed.
  Version the incompatible data contract independently of the release and
  SQLite schema. Test both mixed installation directions and require a
  specific incompatibility notice before writes. A missing companion remains
  a valid catalog-only installation.
- **Late commands, static risk.** The browser times out after 8 s
  (`src/web/ui/api.ts:39-44`). The companion RuntimeAdapter takes a blocking
  edit lock before assigning a fresh 1.8 s deadline. A queued request may
  outlive its caller and still be delivered. Reject competing edits as busy
  or enforce the original admission deadline through dispatch. Simulate a
  stalled channel and concurrent callers. No expired edit should reach the
  runtime. Retain the current rule against retry after uncertain delivery.
- **Worker failure, static risk.** In `src/core/plugin_worker.cpp:65-91`,
  an escaping standard exception stops the worker. The core ready event in
  `src/core/framework.cpp:70-85` does not observe that failure. Published
  state can expire while the core remains ready. Expose worker failure
  separately, reject work after exit and test a throwing control fixture
  followed by orderly shutdown. Preserve dependency-aware unload refusal.

## P2 - simplify and measure

- **Boundaries.** The workbench calls reload_now through
  `src/app/plugin_control.cpp:46-58`. Only tests call request_ui_reload and
  reload_notice in this checkout. Move coverage to the actual control path
  before deleting the obsolete notice state. Retain the exported control
  queue and dependency ordering. Keep battle-specific policy in the companion.
- **Status cost.** Each successful pipe opening sizes a string to 4 MiB
  before the actual reply size is known (`include/ark/workspace_pipe.h:40`).
  Battle streams request status about every 300 ms per active stream
  (`src/web/host.cpp:370-391`). Measure cache misses, bytes initialized,
  CPU and response latency before changing buffering. Preserve the size cap.
- **History.** HistoryRepository enumerates trial files and reads all index
  stamps under a write transaction on each page, including warm reads.
  Measure cold and warm pages at 50 and 5,000 synthetic records. Separate
  reconciliation from paging only if needed. A preset record with a non-string
  code can also throw in both the indexed and fallback reads. Test that one
  malformed record cannot suppress the valid ones.
- **Release.** The deployed EXE and companion each differ in SHA-256 from
  the local 8.9.0 package. Different hashes alone do not prove incompatibility.
  The manifest verifies a single package. Startup file presence and PE import
  checks cannot establish API compatibility. Add a temporary empty workspace
  smoke test against the actual staged pair before publication.

## Verification and limits

Six checks passed during review: web_transport, web_intel, web_metrics,
web_stage_search, squad_contract and web_runtime. The focused Node probes
used extracted TypeScript with stubbed I/O and synthetic data. They establish
state transitions, not real-world timing or browser interaction frequency.
No new native fault injection, load benchmark, full rebuild or game session
was run. Retain the existing SDK, SQLite, HTTP/SSE and named pipes pending
evidence that replacing them would address a measured problem.

## Follow-up validation

The fixes keep desktop version 8.9.0 and database schema 3. Install the
protocol 6 host and companion together. Existing protocol 5 hosts do not
understand the new reserved-slot marker.

- Web rule tests delay create, rename, delete and clear while editing the
  active lineup. They verify the latest formation, the write destination
  and preservation of a rename. Allocation skips the damaged second slot.
- The workspace fixture stalls one command, checks the competing command
  receives busy and verifies that only one start reached the mock endpoint.
- Lifecycle tests inject a throwing control, exercise the real Web control
  channel and verify queued module replacements without the notice API.
- The release check accepts the matched pair and rejects the older local
  companion. It uses a fresh database and refuses to open an existing one.
- In a local synthetic trial, the median of eight warm first-page requests
  with 5,000 files fell from 30.57 ms to 2.98 ms after adding directory
  notifications. With 50 files it stayed near 4.5 ms. These measurements
  include loopback HTTP and are indicative, not release thresholds.
- With a mock runtime, 1,000 polls and 50 squad reads took 5.22 seconds.
  Sampled working set stayed between 21.03 and 21.15 MiB. This short run
  measures the host only and does not establish long-term memory behavior.

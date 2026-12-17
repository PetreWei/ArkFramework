# Browser workbench 8.9

On Windows x64, open `ArkFramework.exe`. Later launches reuse the local service. Closing a tab leaves it in the tray. Left-click to reopen the workbench. Right-click for **Open workbench**, **Authorize connection**, **Restart workbench** and **Quit workbench**. When unavailable, the authorization action is replaced by a disabled status label. System also offers **Quit workbench**.

**Restart workbench** opens a fresh browser session and hands off connection monitoring to the replacement process. It leaves the game running and does not request elevation. Close the old tab after the new one opens. If Windows cannot launch the replacement, the existing workbench stays open.

The tray and browser tab badges follow the same connection state. The workbench requests badge changes on its authenticated event stream with `badge=1`. It receives the current badge on subscription and after transitions, including while the page is hidden. Extra tabs using fallback heartbeats receive the current badge with each heartbeat. Browsers may delay updates for suspended tabs. A grey ring means offline, a blue clock means waiting for the game, and a blue bar indicates startup or loading. A green dot means connected. An amber diamond means the running game needs attention, such as a restart. A red cross indicates missing files or a connection failure. Hover for the exact state.

The browser embeds the SVG variants from `src/app/icons/icons.mjs` and `mark.svg`. Windows uses the checked-in multi-size ICO resources in the same directory. After changing the mark or badges, regenerate the ICO files with `node tools/render-icons.mjs` using the browser test installation of Playwright and Chromium. Normal builds do not run this step.

Select the disconnected status in the header to open System. **Check connection** reads local status without sending battle commands. The workbench checks again when a core appears, the battle plugin changes state or you return to the window. If the game started first and no session exists, the current game must restart. An existing responsive session can reconnect without a restart.

## Catalog refresh and audit

Run from the repository root with the sibling game data, localized game data and resource checkouts. The language generator requires OpenCC. Choose a new output path for each run.

```text
python tools/build_catalog.py --output build/catalog-next
python tools/audit_catalog.py --previews build/catalog-next/data/previews-v1 --index build/catalog-next/data/resource-index.tsv
```

The first command stages the resource index, preview documents, preset formations, language packs, stage sequence and training maps together. It validates the staged files and writes `audit.json`. Review the two generated files under `ui` and update their counterparts under `src/web/ui` before rebuilding the host. The second command checks the staged pack against the checked-in sequence. Running the audit without options checks the installed pack. Keep the data directory local and back up the installed files before replacing the corresponding packs.

A nonzero audit exit indicates inconsistent IDs, resources, categories, references or coverage. Review `missingLevels` and `unassigned` even when validation succeeds. The first lists known records without local level data. The second lists files without a confirmed assignment. Shared resources are expected across variants. The candidate counts describe static data only. Runtime capabilities still determine whether a formation can launch.

The Terminal groups variants by stable source IDs. Standalone map assets remain in the local data pack and are excluded from operation selection. Internal enemy tables are excluded. Preview and unsupported records cannot launch.

## Supplemental operation previews

The optional preview pack adds read-only records without modifying the native resource index. Run these commands from the repository root with the sibling game data checkouts available. Use a fresh output directory for each build.

```text
python tools/build_previews.py --output build/previews-v1
python tests/check_previews.py build/previews-v1
```

Install the verified folder as `runtime/data/previews-v1` beside `resource-index.tsv` and restart the web host. Keep the generated data local. To roll back, move that folder out of the data directory and restart the host. The original index takes precedence on ID collisions.

The generator reads the CN game data and optionally uses the sibling resource and language packs. See `--help` for path overrides. Rebuild after a game data update. The local `coverage.json` lists records without level files and files without a catalog assignment. File counts differ from operation counts because difficulty variants can share a file and a single operation can reference multiple maps. The status API reports the base index size separately from the preview availability flag.

Search by operator name for Paradox Simulation. Integrated Strategies groups linked emergency encounters and numbered replacement maps as variants of the same operation. File-only entries retain local IDs when no official name is available. A map-only record has no enemy or timeline panel. A record without a map remains searchable. All supplemental records disable launch. The displayed level data excludes dynamic mode effects and randomized encounter choices.

## Preset training

Generate the local read-only pack from the same CN data revision used for the catalog.

```text
python tools/build_preset_training.py --output runtime/data/presets-v1
```

Restart the web host after rebuilding. The pack contains fixed builds for predeployed units and deployment cards, including challenge overrides, Training Grounds and Paradox Simulation. Select a portrait or use the operator dropdown to inspect a slot. No changes are written to a custom squad. A mismatched roster shows portraits without guessed stats.

Trust is derived from the level's favor points using the local favor table. The eight attributes use the same calculation as custom squads and exclude talents, battle modifiers and scripted overrides.

## Operation

Squad sits on the left and Stage on the right. Select opens the matching catalog alongside the lineup or map. The other pair opens below at the same near-viewport height, above intelligence. Select on the lower row brings it to the top. Fixed squads use the full lower row for the lineup and read-only details. Keep browsing to compare results, or use Close or Escape to return to the split view. Narrow windows scroll horizontally between panels.

1. The stage code opens a quick switcher for the current chapter. Select opens Terminal. Choosing a mode opens its last available chapter and operation. Choosing a chapter opens its last operation. When multiple difficulties are available, select a difficulty above the operation list to isolate it. Select it again to show all variants. Extreme covers H stages. Changing chapters or searching clears the filter. Archives groups Paradox Simulation by class and includes Training Grounds. Other groups one-off events. Alt+Up/Down navigates across chapters.
2. Press Ctrl+K or Command+K for global search by code, name or ID. Enter opens the strongest match and selects its mode and chapter. The search hint counts operations once across difficulty variants. Custom and Preset are independent filters, both enabled initially. Bookmarked shows saved operations across modes. Changing language preserves the open panel.
3. Zoom with Ctrl+wheel or the floating controls, pan the enlarged map and click to pin a tile. Toggle coordinates and the route independently. Without the tactics pack, route lines join checkpoints directly.
4. Scroll below the first viewport for Enemies, Timeline, Stage Details and Records. Arrow keys, Home and End switch tabs. Select an enemy to filter the timeline. Select again to clear. Times are relative to wave and fragment starts. Orange events are conditional. Branches and triggers can change the actual schedule.
5. Hover over a squad portrait for the name. Select a portrait to edit training. Select an empty slot or use Select in the Squad header to open the operator catalog. Filter by name, code, ID, class or rarity. Select a class to reveal its branch icons. Click a branch again to clear it. The library defaults to newest first using the [PRTS operator list](https://prts.wiki/w/%E5%B9%B2%E5%91%98%E4%B8%80%E8%A7%88) CN release order across languages. Unranked operators follow in numeric ID order in both directions. Name uses Chinese collation across all languages to match PRTS. Rarity ties use class order from Vanguard through Specialist, then Chinese name ascending in either direction. Internal ID uses numeric ordering. Click an active class or rarity again to clear it. Library sorting preserves the lineup. The squad sort button always uses the Operators list’s Rarity ↓ order, regardless of the selected library sort or operator training.
6. Double-click a portrait in Operators to add a member or in Squad to remove one. The + and − buttons also work. Drag from the library onto a slot to add, or from the squad back to the library to remove. Hover or focus a squad portrait to reveal its controls. Drag members to reorder. Select one to configure training. New operators start at maximum promotion, level and potential with the last unlocked skill and first eligible module at their highest ranks. Saved builds keep their settings.
7. Selecting a squad loads it. Edits autosave with a compatible provider. Use ＋ in the dropdown for an empty squad and the pencil to rename one. The broom removes all operators from the active squad while keeping its name. The bin beside each saved squad deletes that squad after confirmation. Deleting the active squad opens the first remaining squad or a blank lineup. Default names run from A through Z. Freed letters are reused. Switching or importing squads keeps the current operation. Clear sits beside Sort. Open the operator catalog for import, export and squad management controls. JSON export and import also work offline.

## Squad attributes

Hover over the icons under the selected operator to identify the eight values. These are offline estimates from the selected elite phase, level, potential, trust and module rank. Trust defaults to 200% and stat bonuses cap at 100%. This setting is saved per squad member for the preview only. Talents, active skills and stage effects are excluded. Redeployment and attack interval use seconds. Attack interval includes direct attack speed modifiers and is rounded to two decimal places without game frame rounding. A dash indicates missing data.

Regenerate the embedded tables with `python tools/build_operator_stats.py ../ArknightsGameData/zh_CN/gamedata/excel` before rebuilding the Web host after a CN data update.

## Language packs

The header switches interface and catalog labels together. Choose Simplified Chinese, Traditional Chinese, English, Japanese or Korean. The choice persists in `config/workspace.ini`. Generate local data packs with Python 3.9+.

```powershell
python -m pip install opencc-python-reimplemented==0.1.7
python tools/build_languages.py ../ArknightsGameData-i18n runtime/data/i18n
```

Use the `i18n` folder beside the installed `resource-index.tsv`. The packs also link skill slots to icons under the local `ArknightsGameResource/skill` directory. Missing images use numbered badges. Keep the five files local. Refresh after updates. The generator uses OpenCC (s2tw) to fill missing Traditional Chinese names from the CN tables. English, Japanese and Korean packs can fall back to English or identifiers. Names and notes entered by users stay unchanged.

## Offline catalog

Companion installations locate `ArknightsGameData` and `ArknightsGameResource` up to five levels above the runtime. The public build has no private provider. It supports prebuilt maps, enemies, spawn fragments, categories and training.

```powershell
python tools/build_offline_catalog.py --data ../ArknightsGameData/zh_CN/gamedata --output build/offline-data
```

Stop the service, back up existing data and install the resulting `resource-index.tsv` and `catalog-v1` together in `runtime/data` or beside the standalone index. Use matching outputs. Art comes from local resources. No Python server is required.

## Migration

Close the previous service and game. Verify the new public installation against `SHA256SUMS` before migrating.

```sh
cmake "-Doutput=package/ArkFramework-browser-8.9.0" -P cmake/verify-release.cmake
```

```sh
cmake "-Dsource=runtime" "-Dtarget=package/ArkFramework-browser/runtime" -P cmake/migrate-runtime.cmake
```

Migration checks for conflicts, preserves sources and verifies hashes. See the [release guide](../README.md#migration). Stop older services manually when switching directories or upgrading from versions lacking service handoff. Compatible same-directory upgrades can prompt to switch.

Export any squads beyond Z **before upgrading**. The companion upgrades `workspace.db` from schema 1 or 2 to schema 3 on first access and keeps only A–Z. Older providers cannot open schema 3. Browser drafts remain separate in `config/web-draft.json`.

## Sessions and drafts

The page and folding controls belong to the tab. Stage, roster, training, bookmarks and recent selections use a shared draft. A stale tab stops autosaving. Export changes before refreshing. A lost command response leaves the outcome unknown. Verify the actual state before retrying. Reconnection never resends commands.

Two tabs can receive event streams. Additional tabs renegotiate every five seconds. Each shares pending requests within the tab and caches eight stage details.

## Native controls

### Connection diagnostics

When the workbench observes the game running without a session, the tray requests a silent Windows notification. It does this once per observed game process during the lifetime of the tray. The operating system may suppress notifications. Clicking the notification opens System in a separate browser tab so an existing editor stays in place. This navigation never requests elevation. The game PID used for notification deduplication stays in the tray process.

The workbench runs a read-only `ConnectionStatus` inside its existing process. The host loop publishes its latest observation. The tray menu and `GET /api/v1/system` read that observation together with the live session phase, ownership and last error. Opening the menu does not start a new process scan. The observation can be up to one polling interval old. Session cancellation rechecks the live state separately. The broker has no launcher callback, command channel or elevation capability.

Choose **Authorize connection** in the header or tray. The tooltip and System page show whether to start or restart the game. Approve the Windows prompt before starting or restarting the game manually. Use **Quit workbench** in System or the tray to exit. System is the main management interface for a managed connection. During an idle closed, game-first or failed state the shared header shows **Authorize connection**. The authenticated, same-origin `POST /api/v1/system` request accepts the exact command `connect`, queues one start through the single-slot `ConnectionRequestQueue`, and returns HTTP 202. The host loop then asks Windows for permission with the fixed elevated `--broker` mode of its own executable. Windows UAC is the explicit authorization; the browser never supplies an executable path or arguments. A declined prompt is reported as a Windows error in System. A managed session runs without a console window or error dialog: its phase comes from shared memory, its errors are retained by `ConnectionStatus`, and the ordinary host logs observed state transitions to `logs/ArkFramework.log`. See [privileged broker responsibilities](broker-privileges.md).

The header and System share one session state resolver. A live core takes priority over the session phase, followed by the tray observation. Windows errors appear in decimal and hexadecimal. A previous failure remains visible in amber after a session ends or while it waits for a new launch. System shows the local observation time. The diagnostic export uses UTC. See the [connection status guide](status-broker.md) for retention limits.

Use **System → Export diagnostics** for a local English text summary of build, session ownership, process IDs, connection, plugin states and the last reported Windows error. It excludes log text, paths, tokens and game content. A manual check or completed settings change supersedes any older status read. Leaving the last view that needs status cancels the outstanding request.

Session transitions print local timestamps with milliseconds, the reporting process ID, severity and source. The Web log viewer reads the latest 96 KiB of `logs/ArkFramework.log`, including host-observed managed session transitions. Use the PID button to filter by the current core. Search and severity filters apply to the entire tail, including older entries beyond the first 150 shown. Export writes the filtered entries in chronological order with UTF-8 encoding and Windows line endings.

System displays a single game status with the core PID when available, offers supported plugin operations and lets you inspect, filter and export logs. The old `browser` flag is ignored. System and `ArkFramework.exe --check` check for `ArkFramework.dll` and `ArkBootstrap.dll`. Plugins are optional. Full installations passively check for a running game in the current Windows session once per second. Only an explicit click on **Authorize connection** in the tray or workbench header starts a headless broker session. Closing the browser does not stop it. An explicit workbench quit signals cancellation for the managed session it owns. It stops waiting without closing the game. In-flight operations finish before shutdown. System offers **Stop waiting for game** during a managed wait. The authenticated, same-origin request accepts the exact command `cancel-wait`. The host rechecks ownership and phase before signalling cancellation and returns HTTP 409 if the wait is no longer cancellable. System identifies the session owner. External sessions are read-only. Native tray text always uses English, regardless of the Web language. Development uses frame version 0 from `<ark/frame_version.h>`.

Local battle requires a compatible provider and plugin. From the game home screen select a stage and 1–32 local members. Filling the twelfth slot reveals an extra slot. Each addition reveals another until the local limit of 32. Extra members use ordinary operator builds. They do not borrow a friend support unit or increase the stage deployment limit. Individual modes may enforce smaller formations. Check preset constraints and use Start in the Stage header. Use the local session controls to return. Minimizing pauses requests and preserves the latest snapshot until the window returns.

### Damage and history

With Damage Meter enabled, Live shows operator damage, DPS and shares. A secondary statistics window omits battle controls. History compares two timestamped records. Stage records filters by exact ID across pages of 50. Older records may lack individual curves.

History shows signed differences as A minus B. The comparison lists operators on either side, including squad members with no damage. It highlights changes in training and planned positions. Partial runs remain marked. A dash in Healing means the meter supplied no usable healing measurement. Healing never contributes to damage, DPS or damage share. HPS uses elapsed battle time. Healing share uses the team healing total. The chart can switch to HPS for records with healing samples from the updated local provider. Totals alone cannot reconstruct a healing curve.

### Intelligence and strategy files

The Intelligence panel sits below the operation workspace. Use Up, Down, Home and End in the left tab list. Scrubbing the Timeline pauses map playback and selects the latest spawn at that fragment-relative time. Conditional and branch spawns remain marked separately.

Click a moving enemy or its legend portrait to pause playback and filter Timeline by enemy. Hover a portrait to inspect its attributes. Map routes estimate static terrain distance, with diagonal movement costing the square root of two and no corner cutting. Timed waits during disappearance advance the clock without drawing a crossing. The deployment slider uses battle seconds and only shows timed placements while scrubbing. Select All to include untimed placements again.

Open the info button beside squad attributes to inspect the selected build. The profile shows base traits, unlocked talents, attack ranges, the selected skill rank and separate module effects. In Intelligence, select an enemy for handbook abilities and available phase labels. Select a special tile in Details to locate it on the map and inspect device effects. Coverage depends on the installed local tables and language.

Use the gear beside Start to adjust starting DP, DP cap, seconds per DP, life points and simultaneous deployments. Each field has a reset button. Reset and Save restores the stage defaults. Settings are scoped to the selected stage in the current browser tab. Switching squads preserves them. A highlighted gear indicates changes.

Enemy multipliers apply to HP, attack and defense. Select a percentage to set all three together or enter individual whole percentages from 10 to 1000. Each 100% value leaves that attribute unchanged. The native plugin appends a local enemy attribute rule to a copy of the level, preserving the original difficulty rules. Intelligence shows the original reference stats. Reset and Save removes the overrides.

Custom squad replaces the preset operator cards on supported levels. Scripted deployments, pre-placed units and tutorials can still impose their own requirements. Training Grounds keeps its fixed roster. For custom squads the workbench checks the squad limit and banned classes before launch. These restrictions do not remove members from your saved squad.

Use Plan on the map, place operators, then open Plans. Enter battle-relative deployment seconds to sort the list. Untimed operators follow timed ones. Equal times retain placement order. Estimated DP uses starting DP, the cap, natural recovery and each configured deployment cost. Negative values flag a shortfall. The estimate excludes talents, skills, refunds and special stage modifiers. Saved layouts retain timing and facing.

The coverage selector aggregates base ranges by Medic or non-Medic class. Numbers show overlap. Ground gaps highlight walkable tiles outside non-Medic ranges. Class membership is an approximation of healing and damage capability. Targeting rules, skills and changing terrain can alter coverage.

Export strategy saves one local JSON file containing the stage, builds, placements, facing and optional timing. Import checks the catalog, builds and terrain before confirmation. Fixed squads use the installed preset. Import never starts a battle. History compares planned deployment seconds with sampled DP and the first one-second damage bucket for each actor. Neither sample proves the time or location of an actual deployment.

**Restore setup** returns to Operation with the historical stage and compatible squad settings. Preset operations keep the current custom squad intact. Review the restored setup and use Start separately. A placement snapshot records the map plan at launch, independent of actual in-battle deployments. A record without a snapshot has no historical placement information.

For accepted web launches, the browser stores the plan, members and trust in a separate local file under `runtime/config/web-run-<request-id>.json`. The run file uses the local launch reply ID, is immutable, and contains no game credentials. Include these files with the original trial history when moving workspaces. The optional companion must preserve the request ID as `requestId` on each record, mark fixed formations with `preset` and supply `squad.members` (empty for fixed formations). For legacy presets the workbench can display the current catalog build. Meters that report healing include a nonnegative `healing` field per actor. Older companions without these fields retain basic damage analysis.

Use `hud.countedKills` and `hud.countedLeaks` only when their sum plus remaining enemies equals the scheduler total in the same frame. Progress includes leaks. `hud.loggerKills` is diagnostic only.

For fixed schedules where every enemy counts and costs one life, the workbench estimates leaks from lost lives and subtracts leaks from departed enemies. Healing, extra damage or disappearing enemies can distort estimates. Conditional, branching, timed, incomplete or contradictory data suppress estimates. `hud.estimatedKills` and `hud.estimatedLeaks` are optional. Each comparison uses its own stage ID for `hud.enemyTotal`. Without a reliable total only remaining enemies are shown.

## Full build

Install Node.js 22.12+, npm and the [build prerequisites](../README.md#build). Keep build and installation directories separate.

```sh
cmake --preset browser
cmake --build --preset browser
ctest --preset browser
cmake --install build/msvc-browser --prefix package/browser
```

Place indexes in `runtime/data` after installation.

## Standalone build

```powershell
cmake --preset web
cmake --build --preset web
ctest --preset web
cmake --install build/msvc-web --component Web --prefix build/msvc-web/release
python tools/build_resource_index.py --data ../ArknightsGameData/zh_CN/gamedata --output build/msvc-web/release/resource-index.tsv
.\build\msvc-web\release\ArkFramework.exe --web
```

The Web component contains the EXE and licenses.

## Local API

- Each service binds to a random loopback port. The browser reads the session token from the URL fragment. Requests use bearer authorization under `/api/v1`. Never share a session URL.
- `GET events` uses streaming fetch. `POST stop` shuts down the service.
- `GET catalog` supplies training and filters. `GET labels/{locale}` serves dictionaries. `GET squads` and `POST squads` manage slots. `GET battle` reads state. State changes require same-origin JSON. Clients that used the retired training route should read catalog and squads separately. Send slot edits only to POST squads. Wait for a new instance ID after reload.
- Place an independently built `ArkWorkspace.dll` beside the executable to enable the companion. The loader uses the executable directory exclusively. Reads can be concurrent. Validate writes inside the provider. Restart the host after replacing the DLL.
- HTTP uses [cpp-httplib v0.70.0](https://github.com/yhirose/cpp-httplib/tree/1f59c57662156cc07bd7638b68534d90b430dff1) under the bundled MIT license.

## Performance checks

```powershell
python tests/web_host.py build/msvc-web/tests/web_host_tests.exe
```

The default test creates its own temporary fixture. Pass an isolated workspace root containing a `data` directory as the second argument to measure startup and repeated requests against a real catalog.

## Refreshing release order

Save the PRTS operator list HTML with its filter data, then run `python tools/build_release_order.py path/to/list.html` and rebuild. Only operator IDs in release order are bundled. The workbench needs no wiki connection.

## Offline module icons

The training panel uses module type icons from the [PRTS module list](https://prts.wiki/w/%E5%B9%B2%E5%91%98%E6%A8%A1%E7%BB%84%E4%B8%80%E8%A7%88). Populate the optional local cache with Python and curl from the project root.

```sh
python tools/cache_module_icons.py ../ArknightsGameData-i18n/cn/gamedata/excel/uniequip_table.json runtime/data/module-icons
```

The command fetches missing PNGs by public type code. The workbench only requests local files and uses a generated badge when a file is missing. Hover to see the module code, name and rank.

## Offline class icons

Run `python tools/cache_class_icons.py runtime/data/class-icons` to cache the eight [Aceship class icons](https://github.com/Aceship/Arknight-Images/tree/main/classes) with curl. The workbench uses local images and falls back to a localized class abbreviation when unavailable.

## Offline branch icons

Run `python tools/cache_branch_icons.py ../ArknightsGameData-i18n/cn/gamedata/excel/uniequip_table.json runtime/data/branch-icons` to fetch missing [PRTS branch icons](https://prts.wiki/w/%E5%88%86%E6%94%AF%E4%B8%80%E8%A7%88). Regenerate the language packs with `tools/build_languages.py` to include branch IDs. Missing images fall back to the branch label.

## Tactical planning

The catalog builder generates an optional `runtime/data/tactics-v1` pack.
To regenerate it separately, run `python tools/build_tactics.py --output build/tactics-v1`
with a fresh output directory and the installed preview index. Install the resulting
directory under `runtime/data` and restart the web host.

Select an enemy and open Timeline to filter spawn groups. The slider selects
one spawn within a group. Times are relative to its fragment. Amber marks
conditional events. Route waits use + for elapsed seconds, W for wave time
and F for fragment time. Walking paths estimate movement across static terrain.
Disconnected segments and disappearances interrupt the line. Choose a
route in the lower map controls and press Play to preview the direction of travel.
The marker moves at one tile per second at 1×. It illustrates geometry only,
skipping waits and ignoring actual enemy speeds and combat effects.

Hatching marks restricted tiles. A cyan diamond marks a fixed unit or device,
and a triangle marks recognized hazards. Hover a tile for details. Enemy
inspection lists known immunities and changes from the level-specific database
entry to the stage override. Dynamic effects and difficulty rules may alter
actual values.

Choose Plan on the map, select a squad member and click a valid tile. Rotate
to inspect their base attack range. Drag a placed operator to move them,
or right-click their tile to rotate. The S1/S2/S3 toggle appears when the
selected skill rank has an explicit range in the local tables. Squad and map selection follow each other, including
during read-only preset inspection. This tab remembers up to 32 recent plans
by stage and squad slot until refresh. Map arrows stay within the selected
timeline fragment and enemy filter. Planning does not issue commands or model skill effects, changing terrain,
or dynamic deployment costs. Stage stats describe the base level options.

### Named plans

Open **Plan → Plans**, enter a name and save the current placements. Select
a name to load it, or reuse the name to overwrite it after confirmation.
Saved layouts are available to any compatible squad on that stage. They
store operator IDs, coordinates and facing only. Importing a JSON layout
applies it to the working draft after validation. Save it explicitly to
keep it. A missing operator, conflicting tile or different stage prevents
the entire import.

The local host keeps each stage's plans in a separate file under
`runtime/config/web-plans-<stage hash>.json` with a 16 KiB limit per stage.
Stale tabs must reopen Plans to read the latest revision before writing.

### Fragment playback

Select a timeline row and choose **Playback**. Play, pause, seek, or change
speed on the map. Numbered markers match the enemy key. The clock starts
at the fragment boundary. Use the arrows to step between fragments, including
across waves. Each fragment starts paused with a fresh clock.

Movement estimates use static path lengths, enemy movement speeds, fixed
waits and fragment-relative waits. The skipped count includes conditional
and branch spawns, unresolved routes and unknown speeds. Markers do not
carry over from earlier fragments. Combat, blocking and speed changes are
outside this preview. Playback and plan changes never issue game commands.

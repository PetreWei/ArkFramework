# Workbench guide

Start `ArkFramework.exe` as a standard user. Use the tray to reopen the local page. In **System**, check that the expected components are available. The public package can run without the optional operation provider.

## Run a local trial

1. Follow the [connection checklist](status-broker.md) and wait for the game home screen.
2. In **Operation**, open **Stage → Select** to browse the Terminal. The stage code switches operations within the current chapter.
3. Check the selected formation in **Squad**. For custom squads, double-click an operator to add or remove them and drag to reorder. Edits save to the selected squad. Preset formations allow inspection only.
4. Review enemy routes on the map and spawn timing in **Intelligence** below the panels. Route previews are estimates.
5. Choose **Start** and deploy manually in the game. Follow statistics in **Live**. After the battle ends, check **History** before retrying.

## Verify a record

Run one of these commands from the source root with Node.js. The watcher waits for a new record. Neither command starts a battle.

```powershell
node --experimental-strip-types tools/verify-battle.mjs --latest --stage 0-1
node --experimental-strip-types tools/verify-battle.mjs --watch 180 --stage 0-1
```

Use `--csv <path>` to compare an analytics export. A consistent record can still describe a defeat.

## Local files

The optional `ArkWorkspace.dll` sits beside the executable. The runtime directory contains the core, plugins, configuration, logs, catalog and cache. Preserve the squad database (`workspace.db`), trial records (`trial-history/*.json`) and exports (`exports/*.csv`) when moving installations. See [migration](build.md#public-release).

## Rebuild optional data

Use local game data and inspect staged output before replacing a working catalog. Keep generated files out of source control.

```powershell
python tools/build_catalog.py --output build/catalog-next
python tools/audit_catalog.py --previews build/catalog-next/data/previews-v1 --index build/catalog-next/data/resource-index.tsv
python tools/build_offline_catalog.py --data ../ArknightsGameData/zh_CN/gamedata --output build/offline-data
```

To refresh localized names in the checkout, run the following in a Python environment with the sibling language data available.

```powershell
python -m pip install opencc-python-reimplemented==0.1.7
python tools/build_languages.py ../ArknightsGameData-i18n runtime/data/i18n
```

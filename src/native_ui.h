#pragma once

namespace ark::ui {
// Native diagnostics and tray commands stay in English across Web locales.
inline constexpr const wchar_t* open() { return L"Open workbench"; }
inline constexpr const wchar_t* connected() { return L"Game connected"; }
inline constexpr const wchar_t* running() { return L"Connecting to game"; }
inline constexpr const wchar_t* missing() { return L"Native runtime incomplete"; }
inline constexpr const wchar_t* launch() { return L"Enable game connection…"; }
inline constexpr const wchar_t* gameOpen() { return L"Game running · Offline"; }
inline constexpr const wchar_t* gameClosed() { return L"Game closed"; }
inline constexpr const wchar_t* stopWaiting() { return L"Stop waiting for game"; }
inline constexpr const wchar_t* waitGame() { return L"Waiting for game"; }
inline constexpr const wchar_t* nextGame() { return L"Waiting for next launch"; }
inline constexpr const wchar_t* loadingGame() { return L"Loading"; }
inline constexpr const wchar_t* failedConnection() { return L"Connection failed"; }
inline constexpr const wchar_t* restart() { return L"Restart web service"; }
inline constexpr const wchar_t* exitManaged() { return L"Quit workbench and stop monitoring"; }
inline constexpr const wchar_t* exitService() { return L"Quit ArkFramework"; }
inline constexpr const wchar_t* alreadyLoaded() { return L"Framework loaded. Check System in the workbench."; }
inline constexpr const wchar_t* missingFiles() { return L"Missing runtime files"; }
inline constexpr const wchar_t* coreRunning() { return L"Framework running. Check System in the workbench."; }
inline constexpr const wchar_t* loaderRunning() { return L"Launcher running. Check System in the workbench."; }
inline constexpr const wchar_t* checkTray() { return L"ArkFramework is running. Check the tray or start the game from Hypergryph Launcher."; }
inline constexpr const wchar_t* launchError() { return L"Launcher failed. Windows error "; }
inline constexpr const wchar_t* unknown() { return L"Could not confirm the current status."; }
inline constexpr const wchar_t* alreadyRunning() { return L"ArkFramework is already running."; }
inline constexpr const wchar_t* windowError() { return L"Could not open the status window. Windows error "; }
inline constexpr const wchar_t* switchPrompt() { return L"Switch to the newly launched workbench?\n\nOld tabs will disconnect. The game will stay open. Saved drafts can be restored. Back up important squads first."; }
inline constexpr const wchar_t* switchTitle() { return L"ArkFramework · Switch version"; }
inline constexpr const wchar_t* exiting() { return L"The previous workbench is still closing. Try again shortly."; }
inline constexpr const wchar_t* openFailed() { return L"Could not start the local service or default browser."; }
inline constexpr const wchar_t* directoryError() { return L"Could not read the runtime directory or desktop session. Check files and permissions."; }
inline constexpr const wchar_t* attached() { return L"Connected to running framework (PID %lu)."; }
inline constexpr const wchar_t* newLogs() { return L"Watching new logs at %ls. Use the launcher from the original directory."; }
inline constexpr const wchar_t* sessionEnded() { return L"Session ended. Reopen the launcher for the next session."; }
inline constexpr const wchar_t* missingFile() { return L"Missing %ls. Keep the launcher directory intact."; }
inline constexpr const wchar_t* notReady() { return L"Framework unavailable. Leave this window open and restart the game for initial setup."; }
inline constexpr const wchar_t* waitError() { return L"Could not wait for game. %ls (Windows error %lu)."; }
inline constexpr const wchar_t* found() { return L"Game detected (PID %lu). Loading…"; }
inline constexpr const wchar_t* loadFailed() { return L"Load failed. %ls (Windows error %lu). No retry for this process."; }
inline constexpr const wchar_t* loaded() { return L"Loaded. Check System in the workbench."; }
inline constexpr const wchar_t* gameExit() { return L"Game closed."; }
inline constexpr const wchar_t* title() { return L"ArkFramework Launcher"; }
inline constexpr const wchar_t* elevating() { return L"The game runs as administrator. Requesting matching permissions…"; }
inline constexpr const wchar_t* denied() { return L"Administrator access unavailable (Windows error %lu)."; }
inline constexpr const wchar_t* directory() { return L"ArkFramework directory · %ls"; }
inline constexpr const wchar_t* storage() { return L"Plugins, logs, caches and exports stay here, outside the game directory."; }
inline constexpr const wchar_t* close() { return L"Press any key to close."; }
inline constexpr const wchar_t* waiting() { return L"Waiting for Arknights. Start the game normally or close this window to exit."; }
} // namespace ark::ui

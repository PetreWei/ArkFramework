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
inline constexpr const wchar_t* attached() { return L"[INFO][Session] Connected to running framework (PID %lu)."; }
inline constexpr const wchar_t* newLogs() { return L"[DEBUG][Session] Following %ls"; }
inline constexpr const wchar_t* sessionEnded() { return L"[INFO][Session] Session ended. Reopen the launcher for the next session."; }
inline constexpr const wchar_t* missingFile() { return L"[ERROR][Session] Missing %ls. Keep the launcher directory intact."; }
inline constexpr const wchar_t* notReady() { return L"[WARN][Session] Framework unavailable. Leave this window open and restart the game for initial setup."; }
inline constexpr const wchar_t* waitError() { return L"[ERROR][Session] Could not wait for game. %ls (Windows error %lu)."; }
inline constexpr const wchar_t* found() { return L"[INFO][Session] Game detected (PID %lu). Loading…"; }
inline constexpr const wchar_t* loadFailed() { return L"[ERROR][Session] Connection failed. %ls (Windows error %lu). No retry for this process."; }
inline constexpr const wchar_t* loaded() { return L"[INFO][Session] Loaded. Check System in the workbench."; }
inline constexpr const wchar_t* gameExit() { return L"[INFO][Session] Game closed."; }
inline constexpr const wchar_t* title() { return L"ArkFramework Launcher"; }
inline constexpr const wchar_t* elevating() { return L"[INFO][Session] Waiting for Windows permission."; }
inline constexpr const wchar_t* denied() { return L"[ERROR][Session] Administrator access unavailable (Windows error %lu)."; }
inline constexpr const wchar_t* directory() { return L"[DEBUG][Session] ArkFramework directory · %ls"; }
inline constexpr const wchar_t* storage() { return L"[DEBUG][Session] Plugins, logs, caches and exports stay here, outside the game directory."; }
inline constexpr const wchar_t* close() { return L"[INFO][Session] Press any key to close."; }
inline constexpr const wchar_t* waiting() { return L"[INFO][Session] Waiting for Arknights. Close this window to stop waiting."; }
} // namespace ark::ui

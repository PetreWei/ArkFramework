#pragma once

namespace ark::ui {
// Native diagnostics and tray commands stay in English across Web locales.
inline constexpr const wchar_t* open() { return L"Open workbench"; }
inline constexpr const wchar_t* connected() { return L"Game connected"; }
inline constexpr const wchar_t* running() { return L"Connecting to game"; }
inline constexpr const wchar_t* missing() { return L"Native runtime incomplete"; }
inline constexpr const wchar_t* gameOpen() { return L"Game running · Offline"; }
inline constexpr const wchar_t* gameClosed() { return L"Game closed"; }
inline constexpr const wchar_t* waitGame() { return L"Waiting for game"; }
inline constexpr const wchar_t* nextGame() { return L"Waiting for next launch"; }
inline constexpr const wchar_t* loadingGame() { return L"Loading"; }
inline constexpr const wchar_t* failedConnection() { return L"Connection failed"; }
inline constexpr const wchar_t* restart() { return L"Restart workbench"; }
inline constexpr const wchar_t* exitService() { return L"Quit workbench"; }
inline constexpr const wchar_t* switchPrompt() { return L"Switch to the newly launched workbench?\n\nOld tabs will disconnect. The game will stay open. Saved drafts can be restored. Back up important squads first."; }
inline constexpr const wchar_t* switchTitle() { return L"ArkFramework · Switch version"; }
inline constexpr const wchar_t* exiting() { return L"The previous workbench is still closing. Try again shortly."; }
inline constexpr const wchar_t* openFailed() { return L"Could not start the local service or default browser."; }
inline constexpr const wchar_t* directoryError() { return L"Could not read the runtime directory or desktop session. Check files and permissions."; }
} // namespace ark::ui

#pragma once
#include "../native_ui.h"
#include "connection_broker.h"
#include "../app/icons/resources.h"
#include <windows.h>
#include <shellapi.h>
#include <string>

namespace ark::web {
class Tray {
public:
    enum Action { Idle, OpenPage, Exit, OpenSystem, Connect, Restart };

    static const wchar_t* connectionLabel(const ConnectionSnapshot& view) {
        if (ConnectionBroker::available(view)) return L"Authorize connection...";
        const auto state = view.state();
        if (state == LauncherState::Unavailable) return L"Connection unavailable";
        if (state == LauncherState::Ready || state == LauncherState::GameOpen) return ark::ui::running();
        return label(state);
    }

    struct Badge { int resource; const char* name; };
    static constexpr Badge badge(LauncherState state) {
        switch (state) {
        case LauncherState::Connected: return {ARK_ICON_CONNECTED, "connected"};
        case LauncherState::Waiting: return {ARK_ICON_WAITING, "waiting"};
        case LauncherState::Running:
        case LauncherState::Loading: return {ARK_ICON_BUSY, "busy"};
        case LauncherState::GameOpen:
        case LauncherState::RestartRequired: return {ARK_ICON_ATTENTION, "attention"};
        case LauncherState::Missing:
        case LauncherState::SessionFailed:
        case LauncherState::Failed: return {ARK_ICON_ERROR, "error"};
        default: return {ARK_ICON_OFFLINE, "offline"};
        }
    }

    explicit Tray(const StatusBroker& status) : status_(status) {
        WNDCLASSW wc{};
        wc.lpfnWndProc = procedure;
        wc.hInstance = GetModuleHandleW(nullptr);
        wc.lpszClassName = L"ArkFramework.Web.Tray";
        if (!RegisterClassW(&wc) && GetLastError() != ERROR_CLASS_ALREADY_EXISTS) return;
        icon_.cbSize = sizeof(icon_);
        icon_.hWnd = CreateWindowExW(WS_EX_TOOLWINDOW, wc.lpszClassName, L"ArkFramework", WS_POPUP,
                                     0, 0, 0, 0, nullptr, nullptr, wc.hInstance, this);
        if (!icon_.hWnd) return;
        icon_.uID = 1;
        icon_.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
        icon_.uCallbackMessage = WM_APP + 1;
        icon_.hIcon = loadIcon(ARK_ICON_OFFLINE);
        wcscpy_s(icon_.szTip, L"ArkFramework 8");
        install();
    }
    Tray(const Tray&) = delete;
    Tray& operator=(const Tray&) = delete;
    ~Tray() {
        if (icon_.hWnd) {
            Shell_NotifyIconW(NIM_DELETE, &icon_);
            DestroyWindow(icon_.hWnd);
        }
    }
    Action pump() {
        MSG msg{};
        while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        if (!installed_ && GetTickCount64() >= retry_) install();
        const auto result = action_;
        action_ = Idle;
        return result;
    }
    bool installed() const { return installed_; }

    void showState(Observation current) {
        if (!icon_.hWnd) return;
        const auto state = current.state;
        if (installed_ && reminder_.observe({state, current.gamePid})) {
            auto notice = icon_;
            notice.uFlags = NIF_INFO | NIF_REALTIME;
            notice.dwInfoFlags = NIIF_INFO | NIIF_NOSOUND | NIIF_RESPECT_QUIET_TIME;
            wcscpy_s(notice.szInfoTitle, L"ArkFramework · Game offline");
            wcscpy_s(notice.szInfo, L"Arknights is already running. Restart the game after approval to connect. Click for details.");
            Shell_NotifyIconW(NIM_MODIFY, &notice);
        }
        std::wstring tip = L"ArkFramework";
        if (state != LauncherState::Unavailable) tip.append(L" · ").append(label(state));
        if (tip == icon_.szTip) return;
        if (auto next = loadIcon(badge(state).resource)) icon_.hIcon = next;
        wcscpy_s(icon_.szTip, tip.c_str());
        if (installed_ && !Shell_NotifyIconW(NIM_MODIFY, &icon_)) installed_ = false;
    }

private:
    // Shared resource handles are owned by Windows and survive Explorer restarts.
    static HICON loadIcon(int id) {
        return static_cast<HICON>(LoadImageW(GetModuleHandleW(nullptr), MAKEINTRESOURCEW(id),
            IMAGE_ICON, GetSystemMetrics(SM_CXSMICON), GetSystemMetrics(SM_CYSMICON), LR_SHARED));
    }

    static const wchar_t* label(LauncherState state) {
        using namespace ark::ui;
        switch (state) {
        case LauncherState::Connected: return connected();
        case LauncherState::Ready: return gameClosed();
        case LauncherState::GameOpen: return gameOpen();
        case LauncherState::Waiting: return waitGame();
        case LauncherState::RestartRequired: return nextGame();
        case LauncherState::Missing: return missing();
        case LauncherState::Loading: return loadingGame();
        case LauncherState::SessionFailed:
        case LauncherState::Failed: return failedConnection();
        default: return running();
        }
    }
    const StatusBroker& status_;
    NOTIFYICONDATAW icon_{};
    ConnectionReminder reminder_;
    Action action_ = Idle;
    bool installed_ = false;
    ULONGLONG retry_ = 0;
    UINT restore_ = RegisterWindowMessageW(L"TaskbarCreated");
    void install() {
        installed_ = icon_.hWnd && Shell_NotifyIconW(NIM_ADD, &icon_);
        retry_ = GetTickCount64() + 5000;
    }
    static LRESULT CALLBACK procedure(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
        if (message == WM_NCCREATE) {
            auto* cs = reinterpret_cast<CREATESTRUCTW*>(l);
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(cs->lpCreateParams));
        }
        auto* tray = reinterpret_cast<Tray*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
        if (tray) {
            if (message == tray->restore_ && message) tray->install();
            if (message == WM_ENDSESSION && w) tray->action_ = Exit;
            if (message == WM_APP + 1) {
                if (l == NIN_BALLOONUSERCLICK) tray->action_ = OpenSystem;
                if (l == WM_LBUTTONUP || l == NIN_KEYSELECT) tray->action_ = OpenPage;
                if (l == WM_RBUTTONUP) {
                    POINT pos{};
                    GetCursorPos(&pos);
                    auto menu = CreatePopupMenu();
                    AppendMenuW(menu, MF_STRING, OpenPage, ark::ui::open());
                    const auto view = tray->status_.snapshot();
                    const bool available = ConnectionBroker::available(view);
                    AppendMenuW(menu, MF_STRING | (available ? MF_ENABLED : MF_GRAYED), Connect,
                                connectionLabel(view));
                    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
                    AppendMenuW(menu, MF_STRING, Restart, ark::ui::restart());
                    AppendMenuW(menu, MF_STRING, Exit, ark::ui::exitService());
                    SetForegroundWindow(hwnd);
                    const int choice = TrackPopupMenu(menu, TPM_RETURNCMD | TPM_RIGHTBUTTON,
                        pos.x, pos.y, 0, hwnd, nullptr);
                    DestroyMenu(menu);
                    PostMessageW(hwnd, WM_NULL, 0, 0);
                    if (choice && tray->action_ != Exit) tray->action_ = static_cast<Action>(choice);
                }
                return 0;
            }
        }
        return DefWindowProcW(hwnd, message, w, l);
    }
};
} // namespace ark::web

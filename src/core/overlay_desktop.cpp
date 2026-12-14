// The entire ImGui workspace moves together. Plugins keep the same context,
// frame callbacks, textures and device across display changes.
#include "overlay.h"

#include <algorithm>
#include <thread>
#include <vector>
#include <backends/imgui_impl_win32.h>
#include <imgui_internal.h>

extern IMGUI_IMPL_API LRESULT ImGui_ImplWin32_WndProcHandler(HWND, UINT, WPARAM, LPARAM);

namespace ark::core {
namespace {
constexpr wchar_t kClass[] = L"ArkFramework.PluginWorkspace";
struct MonitorChoice {
    HMONITOR game;
    HMONITOR other = nullptr;
};

BOOL CALLBACK find_other(HMONITOR monitor, HDC, LPRECT, LPARAM data) {
    auto& choice = *reinterpret_cast<MonitorChoice*>(data);
    if (monitor != choice.game) {
        choice.other = monitor;
        return FALSE;
    }
    return TRUE;
}
} // namespace

void Overlay::set_desktop(bool enabled) {
    preferences_.desktop = enabled;
    plugins_.preferences().update(preferences_);
}

// Never acquire the overlay lock from the workspace message pump. Even
// while Windows runs a modal resize loop, the render thread must be free.
struct Overlay::DesktopSession {
    std::atomic<HWND> window{nullptr};
    std::atomic<bool> closing{false};
    std::atomic<bool> stopped{false};
    std::mutex input_mutex;
    std::vector<MSG> input;
    bool shown = false; // render thread only

    void run(HMONITOR game);
};

LRESULT CALLBACK Overlay::desktop_proc(HWND hwnd, UINT message, WPARAM wp, LPARAM lp) {
    if (message == WM_NCCREATE) {
        auto* create = reinterpret_cast<CREATESTRUCTW*>(lp);
        SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(create->lpCreateParams));
    }
    auto* session = reinterpret_cast<DesktopSession*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    if (!session) {
        return DefWindowProcW(hwnd, message, wp, lp);
    }
    switch (message) {
    case WM_CLOSE:
        session->closing = true;
        ShowWindow(hwnd, SW_HIDE);
        return 0;
    case WM_APP + 1:
        DestroyWindow(hwnd);
        return 0;
    case WM_APP + 2:
        ShowWindow(hwnd, wp ? SW_SHOWNOACTIVATE : SW_HIDE);
        return 0;
    case WM_DESTROY:
        PostQuitMessage(0);
        return 0;
    case WM_LBUTTONDOWN:
    case WM_RBUTTONDOWN:
    case WM_MBUTTONDOWN:
        SetCapture(hwnd);
        break;
    case WM_LBUTTONUP:
    case WM_RBUTTONUP:
    case WM_MBUTTONUP:
        if (!(wp & (MK_LBUTTON | MK_RBUTTON | MK_MBUTTON)) && GetCapture() == hwnd) {
            ReleaseCapture();
        }
        break;
    case WM_MOUSEMOVE: {
        TRACKMOUSEEVENT track{sizeof(track), TME_LEAVE, hwnd, 0};
        TrackMouseEvent(&track);
        break;
    }
    }
    // Only queue value messages, never borrowed pointers.
    if ((message >= WM_MOUSEFIRST && message <= WM_MOUSELAST) ||
        (message >= WM_KEYFIRST && message <= WM_KEYLAST) || message == WM_MOUSELEAVE ||
        message == WM_SETFOCUS || message == WM_KILLFOCUS || message == WM_INPUTLANGCHANGE) {
        std::lock_guard lock(session->input_mutex);
        auto& queue = session->input;
        if (!queue.empty() && message == WM_MOUSEMOVE && queue.back().message == message) {
            queue.pop_back();
        }
        if (queue.size() >= 2048) {
            queue.clear();
            queue.push_back({hwnd, WM_KILLFOCUS, 0, 0});
        }
        queue.push_back({hwnd, message, wp, lp});
    }
    return DefWindowProcW(hwnd, message, wp, lp);
}

void Overlay::DesktopSession::run(HMONITOR game) {
    WNDCLASSW wc{};
    wc.hInstance = GetModuleHandleW(nullptr);
    wc.lpfnWndProc = desktop_proc;
    wc.hCursor = LoadCursorW(nullptr, MAKEINTRESOURCEW(32512));
    wc.lpszClassName = kClass;
    if (!RegisterClassW(&wc) && GetLastError() != ERROR_CLASS_ALREADY_EXISTS) {
        return;
    }
    MonitorChoice choice{game};
    EnumDisplayMonitors(nullptr, nullptr, find_other, reinterpret_cast<LPARAM>(&choice));
    MONITORINFO info{};
    info.cbSize = sizeof(info);
    if (!GetMonitorInfoW(choice.other ? choice.other : choice.game, &info)) {
        return;
    }
    const RECT area = info.rcWork;
    const int width = (std::min)(1600L, area.right - area.left);
    const int height = (std::min)(960L, area.bottom - area.top);
    HWND hwnd = CreateWindowExW(WS_EX_APPWINDOW, kClass, L"ArkFramework 插件工作台",
                               WS_OVERLAPPEDWINDOW, area.left + (area.right - area.left - width) / 2,
                               area.top + (area.bottom - area.top - height) / 2, width, height,
                               nullptr, nullptr, wc.hInstance, this);
    if (!hwnd) {
        return;
    }
    window = hwnd;
    MSG msg{};
    if (!closing) {
        while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }
    window = nullptr;
    if (IsWindow(hwnd)) {
        DestroyWindow(hwnd);
    }
}

bool Overlay::create_desktop() {
    if (!desktop_session_) {
        const auto monitor = MonitorFromWindow(window_, MONITOR_DEFAULTTONEAREST);
        auto session = std::make_shared<DesktopSession>();
        std::thread([session, monitor] {
            session->run(monitor);
            session->stopped = true;
        }).detach();
        desktop_session_ = session;
    }
    if (desktop_session_->stopped) {
        return false;
    }
    desktop_ = desktop_session_->window.load();
    if (!desktop_) {
        return true; // Window creation is asynchronous.
    }
    IDXGIFactory* factory = nullptr;
    if (FAILED(swap_chain_->GetParent(__uuidof(IDXGIFactory), reinterpret_cast<void**>(&factory)))) {
        return false;
    }
    DXGI_SWAP_CHAIN_DESC desc{};
    desc.OutputWindow = desktop_;
    desc.BufferDesc.Format = DXGI_FORMAT_R8G8B8A8_UNORM;
    desc.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
    desc.BufferCount = 1;
    desc.SampleDesc.Count = 1;
    desc.Windowed = TRUE;
    desc.SwapEffect = DXGI_SWAP_EFFECT_DISCARD;
    const HRESULT hr = factory->CreateSwapChain(device_, &desc, &desktop_chain_);
    factory->Release();
    return SUCCEEDED(hr) && resize_desktop();
}

bool Overlay::resize_desktop() {
    RECT client{};
    if (!GetClientRect(desktop_, &client)) {
        return false;
    }
    if (!client.right || !client.bottom || IsIconic(desktop_)) {
        return desktop_target_ != nullptr;
    }
    if (desktop_target_ && desktop_width_ == static_cast<UINT>(client.right) &&
        desktop_height_ == static_cast<UINT>(client.bottom)) {
        return true;
    }
    if (desktop_target_) {
        desktop_target_->Release();
        desktop_target_ = nullptr;
        if (FAILED(desktop_chain_->ResizeBuffers(0, 0, 0, DXGI_FORMAT_UNKNOWN, 0))) {
            return false;
        }
    }
    desktop_width_ = client.right;
    desktop_height_ = client.bottom;
    ID3D11Texture2D* buffer = nullptr;
    if (FAILED(desktop_chain_->GetBuffer(0, __uuidof(ID3D11Texture2D),
                                         reinterpret_cast<void**>(&buffer)))) {
        return false;
    }
    const HRESULT hr = device_->CreateRenderTargetView(buffer, nullptr, &desktop_target_);
    buffer->Release();
    return SUCCEEDED(hr);
}

void Overlay::release_desktop() {
    if (desktop_target_) {
        desktop_target_->Release();
        desktop_target_ = nullptr;
    }
    if (desktop_chain_) {
        desktop_chain_->Release();
        desktop_chain_ = nullptr;
    }
    desktop_ = nullptr;
    if (auto session = std::move(desktop_session_)) {
        session->closing = true;
        if (HWND hwnd = session->window.load()) {
            PostMessageW(hwnd, WM_APP + 1, 0, 0);
        }
    }
}

void Overlay::update_desktop() {
    const bool was_desktop = desktop_ != nullptr;
    if (desktop_ && (desktop_session_->closing || desktop_session_->stopped)) {
        set_desktop(false);
        overlay_visible_ = menu_visible_ = true;
    }
    if (preferences_.desktop && !(desktop_ ? resize_desktop() : create_desktop())) {
        plugins_.log(3, "Desktop workspace unavailable, returning to overlay");
        set_desktop(false);
    }
    if (!preferences_.desktop && desktop_session_) {
        release_desktop();
    }
    if (was_desktop != (desktop_ != nullptr)) {
        plugins_.set_input_capture(false, false);
        ImGui::ClearActiveID();
        ImGuiIO& io = ImGui::GetIO();
        io.ClearEventsQueue();
        io.ClearInputKeys();
        io.ClearInputMouse();
        ImGui_ImplWin32_Shutdown();
        platform_ready_ = ImGui_ImplWin32_Init(desktop_ ? desktop_ : window_);
        plugins_.log(1, desktop_ ? "Desktop workspace active" : "Game overlay active");
    }
    if (!desktop_ || !platform_ready_) {
        return;
    }
    std::vector<MSG> input;
    {
        std::lock_guard lock(desktop_session_->input_mutex);
        input.swap(desktop_session_->input);
    }
    for (const auto& msg : input) {
        if (msg.message == WM_KEYUP && msg.wParam == VK_INSERT) {
            overlay_visible_ = !overlay_visible_;
            menu_visible_ = true;
        }
        ImGui_ImplWin32_WndProcHandler(desktop_, msg.message, msg.wParam, msg.lParam);
    }
    if (desktop_session_->shown != overlay_visible_) {
        PostMessageW(desktop_, WM_APP + 2, overlay_visible_, 0);
        desktop_session_->shown = overlay_visible_;
    }
}
} // namespace ark::core

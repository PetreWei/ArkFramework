// The entire ImGui workspace moves together. Plugins keep the same context,
// frame callbacks, textures and device across display changes.
#include "overlay.h"

#include <algorithm>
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

LRESULT CALLBACK Overlay::desktop_proc(HWND hwnd, UINT message, WPARAM wp, LPARAM lp) {
    if (message == WM_APP + 1) {
        DestroyWindow(hwnd);
        return 0;
    }
    if (instance_ && hwnd == instance_->desktop_ && !instance_->stopping_) {
        auto& self = *instance_;
        if (message == WM_CLOSE) {
            self.desktop_closed_ = true;
            return 0;
        }
        if (message == WM_KEYUP && wp == VK_INSERT) {
            self.overlay_visible_ = !self.overlay_visible_;
            self.menu_visible_ = true;
            return 0;
        }
        if (self.platform_ready_ && self.desktop_chain_) {
            ImGui::SetCurrentContext(self.imgui_);
            if (ImGui_ImplWin32_WndProcHandler(hwnd, message, wp, lp)) {
                return 1;
            }
        }
    }
    return DefWindowProcW(hwnd, message, wp, lp);
}

bool Overlay::create_desktop() {
    WNDCLASSW wc{};
    wc.hInstance = GetModuleHandleW(nullptr);
    wc.lpfnWndProc = desktop_proc;
    wc.hCursor = LoadCursorW(nullptr, MAKEINTRESOURCEW(32512));
    wc.lpszClassName = kClass;
    if (!RegisterClassW(&wc) && GetLastError() != ERROR_CLASS_ALREADY_EXISTS) {
        return false;
    }
    MonitorChoice choice{MonitorFromWindow(window_, MONITOR_DEFAULTTONEAREST)};
    EnumDisplayMonitors(nullptr, nullptr, find_other, reinterpret_cast<LPARAM>(&choice));
    MONITORINFO info{};
    info.cbSize = sizeof(info);
    if (!GetMonitorInfoW(choice.other ? choice.other : choice.game, &info)) {
        return false;
    }
    const RECT area = info.rcWork;
    const int width = (std::min)(1600L, area.right - area.left);
    const int height = (std::min)(960L, area.bottom - area.top);
    desktop_ = CreateWindowExW(WS_EX_APPWINDOW, kClass, L"ArkFramework 插件工作台",
                               WS_OVERLAPPEDWINDOW, area.left + (area.right - area.left - width) / 2,
                               area.top + (area.bottom - area.top - height) / 2, width, height,
                               nullptr, nullptr, wc.hInstance, nullptr);
    if (!desktop_) {
        return false;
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
    HWND old = desktop_;
    desktop_ = nullptr;
    desktop_closed_ = false;
    if (old && IsWindow(old)) {
        if (GetWindowThreadProcessId(old, nullptr) == GetCurrentThreadId()) {
            DestroyWindow(old);
        } else {
            PostMessageW(old, WM_APP + 1, 0, 0);
        }
    }
}

void Overlay::update_desktop() {
    const bool was_desktop = desktop_ != nullptr;
    if (desktop_) {
        // Unity's render thread need not have its own message loop.
        MSG msg{};
        while (PeekMessageW(&msg, desktop_, 0, 0, PM_REMOVE)) {
            if (msg.message == WM_QUIT) {
                PostQuitMessage(static_cast<int>(msg.wParam));
                break;
            }
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        if (desktop_closed_ || !IsWindow(desktop_)) {
            set_desktop(false);
            overlay_visible_ = menu_visible_ = true;
        }
    }
    if (preferences_.desktop && !(desktop_ ? resize_desktop() : create_desktop())) {
        plugins_.log(3, "Desktop workspace unavailable, returning to overlay");
        set_desktop(false);
    }
    if (!preferences_.desktop && desktop_) {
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
    if (desktop_ && (IsWindowVisible(desktop_) != FALSE) != overlay_visible_) {
        ShowWindow(desktop_, overlay_visible_ ? SW_SHOWNOACTIVATE : SW_HIDE);
    }
}
} // namespace ark::core

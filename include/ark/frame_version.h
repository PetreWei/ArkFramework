#pragma once
// Version zero explicitly opts into frame callbacks without a GUI context.
// Reject mixed runtimes before any plugin initialization or callback.
#ifdef ARK_BROWSER_ONLY
#define ARK_FRAME_GUI_VERSION 0u
#else
#include <imgui.h>
#define ARK_FRAME_GUI_VERSION IMGUI_VERSION_NUM
#endif

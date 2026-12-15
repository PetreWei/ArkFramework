#pragma once
// Version zero explicitly opts into frame callbacks without a GUI context.
// Reject mixed runtimes before any plugin initialization or callback.
#define ARK_FRAME_GUI_VERSION 0u

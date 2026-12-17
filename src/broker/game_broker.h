#pragma once

#include <filesystem>

namespace ark::broker {

// Headless elevated game-injection broker for a workbench-managed session.
// The workbench host authorizes and launches this fixed mode with Windows UAC;
// the broker only watches for the game, loads the core and observes the
// existing stop event and status channel. It has no console, dialog, file
// logging, network listener or browser-supplied arguments.
int run_game_broker(const std::filesystem::path& root);

} // namespace ark::broker

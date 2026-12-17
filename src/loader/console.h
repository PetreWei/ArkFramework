#pragma once

#include <filesystem>
#include <string>

namespace ark::loader {

// Writes UTF-16 text to a console, or UTF-8 when stdout is redirected.
void write_console(const std::wstring& text);

std::wstring utf8_to_wide(const std::string& text);

// Prints one timestamped line with the process ID; `format` follows swprintf conventions.
void print_status(const wchar_t* format, ...);

// Managed sessions have no console. Their status lines also go to this UTF-8
// log file so System can show connection diagnostics in one place.
void set_status_log(std::filesystem::path path);

// Prompts and waits for a key press; returns immediately without an attached console.
void wait_for_key_press();

} // namespace ark::loader

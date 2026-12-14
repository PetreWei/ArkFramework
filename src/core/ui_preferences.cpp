#include "ui_preferences.h"

#include <windows.h>

#include <fstream>
#include <string>

namespace ark::core {
namespace {
bool valid_scale(int scale) {
    return scale >= 0 && scale < UiPreferences::kScaleCount;
}
} // namespace

UiPreferenceStore::UiPreferenceStore(const std::filesystem::path& root)
    : file_(root / "ui-settings.txt") {
    std::ifstream input(file_);
    UiPreferences value;
    std::string version;
    int follow = 0;
    char extra = 0;
    if (!(input >> version >> value.scale >> follow) || !valid_scale(value.scale) ||
        (follow != 0 && follow != 1)) {
        return;
    }
    if (version == "ArkUI-2") {
        if (!(input >> value.desktop)) {
            return;
        }
    } else if (version != "ArkUI-1") {
        return;
    }
    if (!(input >> extra)) {
        value.follow_logs = follow != 0;
        current_.store(value);
    }
}

void UiPreferenceStore::update(UiPreferences value) {
    if (valid_scale(value.scale) && current_.exchange(value) != value) {
        dirty_ = true;
    }
}

bool UiPreferenceStore::flush() {
    if (!dirty_.exchange(false)) {
        return true;
    }
    const auto value = current_.load();
    auto temp = file_;
    temp += "." + std::to_string(GetCurrentProcessId()) + ".tmp";
    std::ofstream output(temp);
    if (!output) {
        return false;
    }
    output << "ArkUI-2 " << value.scale << ' ' << value.follow_logs << ' ' << value.desktop << '\n';
    output.close();
    if (output && MoveFileExW(temp.c_str(), file_.c_str(),
                              MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
        return true;
    }
    std::error_code ignored;
    std::filesystem::remove(temp, ignored);
    return false;
}

} // namespace ark::core

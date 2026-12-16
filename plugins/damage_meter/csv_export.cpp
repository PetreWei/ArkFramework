#include "csv_export.h"

#include <windows.h>

#include <filesystem>
#include <sstream>
#include <iomanip>

namespace ark::damage_meter {
namespace {

constexpr char kUtf8Bom[] = "\xEF\xBB\xBF";
constexpr char kHeader[] =
    "Operator,Operator ID,Actual HP loss,Calculated damage,Actual DPS,Calculated DPS,Actual share,Calculated share,Elemental buildup,Game time (seconds),Effective healing\n";
constexpr int kDecimalPlaces = 4;

double ratio(double value, double total) {
    return total ? value / total : 0;
}

std::filesystem::path utf8_path(const char* text) {
    return std::filesystem::path(std::u8string(reinterpret_cast<const char8_t*>(text)));
}

std::string path_to_utf8(const std::filesystem::path& path) {
    const std::u8string text = path.u8string();
    return std::string(reinterpret_cast<const char*>(text.data()), text.size());
}

} // namespace

std::optional<std::string> write_csv_report(const char* root_directory, const BattleStats& stats,
                                            const std::vector<const ActorRow*>& rows,
                                            const ActorNameMap& actor_names) {
    const std::filesystem::path directory = utf8_path(root_directory) / "exports";
    std::filesystem::create_directories(directory);
    std::ostringstream stream;
    stream << kUtf8Bom << kHeader;
    const double duration = stats.duration();
    const double actual_total = stats.total(true);
    const double calculated_total = stats.total(false);
    stream << std::fixed << std::setprecision(kDecimalPlaces);
    for (const ActorRow* row : rows) {
        stream << display_name(actor_names, row->id) << ',' << row->id << ',' << row->actual << ','
               << row->calculated << ',' << ratio(row->actual, duration) << ','
               << ratio(row->calculated, duration) << ',' << ratio(row->actual, actual_total) << ','
               << ratio(row->calculated, calculated_total) << ',' << row->elemental_buildup << ','
               << stats.game_time << ',' << row->healing << '\n';
    }
    if (!stream) return std::nullopt;
    const auto bytes = stream.view();
    if (bytes.size() > MAXDWORD) return std::nullopt;
    // A hot reload can restart the battle counter in the same process.
    const auto stem = "damage-" + std::to_string(GetCurrentProcessId()) + "-" +
                      std::to_string(stats.battle);
    for (unsigned n = 0; n < 10000; ++n) {
        const auto file = directory / (stem + (n ? "-" + std::to_string(n) : "") + ".csv");
        HANDLE out = CreateFileW(file.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW,
                                 FILE_ATTRIBUTE_NORMAL, nullptr);
        if (out == INVALID_HANDLE_VALUE) {
            if (GetLastError() == ERROR_FILE_EXISTS) continue;
            return std::nullopt;
        }
        DWORD written = 0;
        const bool ok = WriteFile(out, bytes.data(), static_cast<DWORD>(bytes.size()), &written,
                                  nullptr) && written == bytes.size();
        if (!CloseHandle(out) || !ok) return std::nullopt;
        return path_to_utf8(file);
    }
    return std::nullopt;
}

} // namespace ark::damage_meter

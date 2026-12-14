#pragma once

#include <atomic>
#include <filesystem>

namespace ark::core {

struct UiPreferences {
    static constexpr int kScaleCount = 7;
    static constexpr int kDefaultScale = 2;
    int scale = kDefaultScale;
    bool follow_logs = true;
    bool desktop = false;
    bool operator==(const UiPreferences&) const = default;
};

// UI changes are published without file I/O. Only the worker (or stop after
// joining it) flushes changes, so a slow disk never blocks the render thread.
class UiPreferenceStore {
public:
    explicit UiPreferenceStore(const std::filesystem::path& root);
    UiPreferences get() const { return current_.load(); }
    void update(UiPreferences value);
    bool flush();

private:
    std::filesystem::path file_;
    std::atomic<UiPreferences> current_{UiPreferences{}};
    std::atomic<bool> dirty_{false};
};

} // namespace ark::core

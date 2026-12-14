#pragma once

#include <ark/resources.h>
#include <filesystem>
#include <list>
#include <mutex>
#include <string>
#include <vector>

namespace ark::workspace {

class ResourceCatalog {
public:
    ResourceCatalog();
    // Call before publishing the service. Failed loads preserve the previous snapshot.
    bool load(const std::filesystem::path& root) noexcept;
    const ArkResourcesV1* service() const noexcept { return &service_; }

private:
    using Entries = std::vector<ArkResourceEntryV1>;
    struct Avatar {
        std::string id;
        std::vector<char> png;
    };
    size_t avatar(const char* id, void* buffer, size_t capacity);

    ArkResourcesV1 service_{};
    Entries stages_, characters_;
    std::filesystem::path avatars_;
    std::mutex mutex_;
    std::list<Avatar> cache_;
};

} // namespace ark::workspace

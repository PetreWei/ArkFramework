#pragma once
#include <ark/resources.h>
#include <array>
#include <string>
#include <vector>

namespace ark::workspace {
struct Portrait {
    static constexpr int side = 80;
    std::array<unsigned, side * side> rgba{};
    bool decode(std::vector<unsigned char>& png);
};

class ResourceBrowser {
public:
    void draw(const ArkResourcesV1& service);
private:
    void filter(const ArkResourcesV1& service);
    void preview(const ArkResourcesV1& service, const ArkResourceEntryV1& entry);
    bool characters_ = true;
    char query_[128]{};
    std::vector<unsigned> matches_;
    int selected_ = -1;
    std::string portrait_id_;
    Portrait portrait_;
    bool available_ = false;
};
} // namespace ark::workspace

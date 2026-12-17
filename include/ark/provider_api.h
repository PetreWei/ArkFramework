#pragma once
#include <cstddef>

namespace ark::web {
using Sink = bool (*)(void*, const char*, size_t) noexcept;
template<class Query> struct ProviderTableV1 {
    unsigned size, version;
    void* context;
    void (*destroy)(void*) noexcept;
    bool (*invoke)(void*, Query, const char*, size_t, unsigned, void*, Sink) noexcept;
};
} // namespace ark::web

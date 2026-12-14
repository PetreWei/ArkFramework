#pragma once

#include <stddef.h>
#include <stdint.h>

// Provided by workspace.dll. Declare the dependency before require_service.
// Results are caller-owned copies. All strings are UTF-8, including identifiers.
inline constexpr char kResourceService[] = "ark.resources";
inline constexpr uint32_t kResourceAbi = 1;

struct ArkResourceEntryV1 {
    char id[128]{};
    char name[256]{};
    char code[128]{};      // stage code or character display number
    char category[64]{};   // stage type or character profession
    uint32_t rarity{};     // character stars, zero for stages
};

struct ArkResourcesV1 {
    void* context;
    uint32_t stage_count;
    uint32_t character_count;
    bool (*stage)(void*, const char* id, ArkResourceEntryV1*);
    bool (*character)(void*, const char* id, ArkResourceEntryV1*);
    bool (*stage_at)(void*, uint32_t index, ArkResourceEntryV1*);
    bool (*character_at)(void*, uint32_t index, ArkResourceEntryV1*);
    // Returns PNG byte count, or zero if unavailable. Copies only when capacity
    // suffices. First access may read from disk, so avoid calling every frame.
    size_t (*avatar)(void*, const char* id, void* buffer, size_t capacity);
};

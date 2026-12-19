# Vendored sources are built offline. Update the pins alongside the source trees.
set(MINHOOK_VERSION "1.3.4")
set(CPP_HTTPLIB_VERSION "0.70.0")

# Only the x64 static library sources and license are vendored.
add_library(ark_minhook STATIC
  minhook/src/buffer.c
  minhook/src/hook.c
  minhook/src/trampoline.c
  minhook/src/hde/hde64.c)
set_target_properties(ark_minhook PROPERTIES
  VERSION "${MINHOOK_VERSION}"
  URL "https://github.com/TsudaKageyu/minhook/releases/tag/v${MINHOOK_VERSION}")
target_include_directories(ark_minhook PUBLIC minhook/include)
target_compile_definitions(ark_minhook PRIVATE NOMINMAX WIN32_LEAN_AND_MEAN)
install(FILES minhook/LICENSE.txt DESTINATION licenses RENAME MinHook.txt)

if(ARK_WEB)
  set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/cpp-httplib/httplib.h")
  file(STRINGS cpp-httplib/httplib.h version_line REGEX "^#define CPPHTTPLIB_VERSION " LIMIT_COUNT 1)
  if(NOT version_line STREQUAL "#define CPPHTTPLIB_VERSION \"${CPP_HTTPLIB_VERSION}\"")
    message(FATAL_ERROR "Expected cpp-httplib ${CPP_HTTPLIB_VERSION}, found '${version_line}'")
  endif()
  add_library(ark_httplib INTERFACE)
  target_include_directories(ark_httplib INTERFACE cpp-httplib)
  target_link_libraries(ark_httplib INTERFACE ws2_32)
  install(FILES cpp-httplib/LICENSE DESTINATION licenses RENAME cpp-httplib.txt COMPONENT Web)
endif()

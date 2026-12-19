cmake_minimum_required(VERSION 3.22)
project(ArkPluginSDK LANGUAGES NONE)

add_library(PluginSDK INTERFACE)
add_library(Ark::PluginSDK ALIAS PluginSDK)
target_include_directories(PluginSDK INTERFACE
  "$<BUILD_INTERFACE:${CMAKE_CURRENT_SOURCE_DIR}/include>"
  "$<INSTALL_INTERFACE:include>")

if(PROJECT_IS_TOP_LEVEL)
  install(TARGETS PluginSDK EXPORT ArkPluginSDK)
  install(EXPORT ArkPluginSDK NAMESPACE Ark:: FILE ArkPluginSDKConfig.cmake
    DESTINATION lib/cmake/ArkPluginSDK)
  install(FILES include/ark/plugin.h include/ark/frame_version.h DESTINATION include/ark)
  install(FILES ../LICENSE DESTINATION .)
endif()

cmake_minimum_required(VERSION 3.22)
project(ArkPluginSDK LANGUAGES NONE)

# Expose only the versioned plugin contract, including in source-tree builds.
set(headers plugin.h frame_version.h)
foreach(header IN LISTS headers)
  configure_file("../include/ark/${header}" "include/ark/${header}" COPYONLY)
endforeach()
add_library(PluginSDK INTERFACE)
add_library(Ark::PluginSDK ALIAS PluginSDK)
target_include_directories(PluginSDK INTERFACE
  "$<BUILD_INTERFACE:${CMAKE_CURRENT_BINARY_DIR}/include>"
  "$<INSTALL_INTERFACE:include>")

if(PROJECT_IS_TOP_LEVEL)
  install(TARGETS PluginSDK EXPORT ArkPluginSDK)
  install(EXPORT ArkPluginSDK NAMESPACE Ark:: FILE ArkPluginSDKConfig.cmake
    DESTINATION lib/cmake/ArkPluginSDK)
  foreach(header IN LISTS headers)
    install(FILES "${CMAKE_CURRENT_BINARY_DIR}/include/ark/${header}" DESTINATION include/ark)
  endforeach()
  install(FILES ../LICENSE DESTINATION .)
endif()

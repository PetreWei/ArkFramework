# Source-tree contracts for first-party components. External plugins use sdk/ alone.
include_guard(GLOBAL)
get_filename_component(ark_source "${CMAKE_CURRENT_LIST_DIR}/.." ABSOLUTE)
add_subdirectory("${ark_source}/sdk" "${CMAKE_CURRENT_BINARY_DIR}/sdk")
add_library(ark_headers INTERFACE)
target_include_directories(ark_headers INTERFACE "${ark_source}/include")
target_link_libraries(ark_headers INTERFACE Ark::PluginSDK)
target_compile_definitions(ark_headers INTERFACE UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN)

add_library(ark_runtime INTERFACE)
target_include_directories(ark_runtime INTERFACE "${ark_source}/src/runtime")
target_link_libraries(ark_runtime INTERFACE ark_headers)

function(ark_add_resources)
  if(NOT TARGET ark_resources)
    add_subdirectory("${CMAKE_CURRENT_FUNCTION_LIST_DIR}/../src/resources" "${CMAKE_CURRENT_BINARY_DIR}/resources")
  endif()
endfunction()

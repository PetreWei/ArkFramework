add_library(ark_resources STATIC resource_catalog.cpp portrait.cpp)
target_compile_features(ark_resources PUBLIC cxx_std_20)
target_include_directories(ark_resources PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}" "${CMAKE_CURRENT_SOURCE_DIR}/../../include")
target_link_libraries(ark_resources PRIVATE ole32 windowscodecs)

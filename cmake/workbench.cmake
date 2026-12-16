set(web "${CMAKE_CURRENT_SOURCE_DIR}/src/web")
set(ui "${web}/ui")
find_program(ARK_NPM NAMES npm.cmd npm REQUIRED)
find_program(ARK_NODE_EXECUTABLE node REQUIRED)
file(GLOB inputs CONFIGURE_DEPENDS "${ui}/*.vue" "${ui}/*.ts" "${ui}/*.json" "${ui}/*.png")
add_custom_command(OUTPUT "${ui}/node_modules/.ark-installed"
  COMMAND "${ARK_NPM}" ci --ignore-scripts --no-audit --no-fund
  COMMAND "${CMAKE_COMMAND}" -E touch "${ui}/node_modules/.ark-installed"
  WORKING_DIRECTORY "${ui}" DEPENDS "${ui}/package-lock.json" "${ui}/package.json" VERBATIM)
set(bundle "${CMAKE_CURRENT_BINARY_DIR}/workbench-ui")
add_custom_command(OUTPUT "${bundle}/shell.js" "${bundle}/shell.css"
  COMMAND "${ARK_NPM}" run build -- --outDir "${bundle}" --emptyOutDir
  WORKING_DIRECTORY "${ui}"
  DEPENDS ${inputs} "${ui}/node_modules/.ark-installed" VERBATIM)
add_custom_command(OUTPUT "${CMAKE_CURRENT_BINARY_DIR}/web_page.cpp"
  COMMAND "${ARK_NODE_EXECUTABLE}" "${web}/embed.mjs" "${bundle}" "${CMAKE_CURRENT_BINARY_DIR}/web_page.cpp" "${PROJECT_VERSION_MAJOR}.${PROJECT_VERSION_MINOR}"
  WORKING_DIRECTORY "${ui}"
  DEPENDS "${bundle}/shell.js" "${bundle}/shell.css" "${web}/workbench.html" "${web}/workbench.css" "${web}/embed.mjs" VERBATIM)
install(FILES "${ui}/VUE-LICENSE.txt" DESTINATION licenses COMPONENT Web)

add_executable(ArkFrameworkApp WIN32 src/app/main.cpp)
set_target_properties(ArkFrameworkApp PROPERTIES OUTPUT_NAME ArkFramework PDB_NAME ArkFrameworkApp)
target_link_libraries(ArkFrameworkApp PRIVATE ark_loader)
ark_output_directory("${ARK_DIST_DIRECTORY}" ArkFrameworkApp)

add_library(ark_web STATIC src/web/host.cpp src/web/provider_loader.cpp "${CMAKE_CURRENT_BINARY_DIR}/web_page.cpp")
target_include_directories(ark_web PUBLIC src/web PRIVATE third_party/cpp-httplib-0.70.0)
target_compile_definitions(ark_web PRIVATE NOMINMAX WIN32_LEAN_AND_MEAN _WIN32_WINNT=0x0a00)
target_link_libraries(ark_web PRIVATE ark_resources ws2_32 bcrypt crypt32 shell32 user32)
target_link_libraries(ArkFrameworkApp PRIVATE ark_web)
install(FILES third_party/cpp-httplib-0.70.0/LICENSE DESTINATION licenses RENAME cpp-httplib.txt COMPONENT Web)
install(FILES "$<TARGET_FILE:ArkFrameworkApp>" DESTINATION . COMPONENT Web EXCLUDE_FROM_ALL)
install(FILES LICENSE DESTINATION . COMPONENT Web EXCLUDE_FROM_ALL)

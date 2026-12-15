cmake_minimum_required(VERSION 3.22)
project(ArkFramework VERSION 1.0.0 LANGUAGES C CXX)

if(NOT WIN32 OR NOT CMAKE_SIZEOF_VOID_P EQUAL 8)
  message(FATAL_ERROR "ArkFramework targets Windows x64")
endif()

option(ARK_BROWSER_ONLY "Build the native runtime without desktop panels or ImGui" OFF)
if(ARK_BROWSER_ONLY)
  add_compile_definitions(ARK_BROWSER_ONLY)
else()
  set(ARK_GUI_LIB ArkImGui)
endif()

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

set(ARK_DIST_DIRECTORY "${CMAKE_BINARY_DIR}/dist" CACHE PATH "Runtime output directory")
set(ARK_TEST_DIRECTORY "${CMAKE_BINARY_DIR}/tests")
set(IMGUI_DIR "${CMAKE_CURRENT_SOURCE_DIR}/third_party/imgui-1.91.9b")
set(MINHOOK_DIR "${CMAKE_CURRENT_SOURCE_DIR}/third_party/minhook-1.3.4")

# Places a target's DLL/EXE in `directory` for every build configuration.
function(ark_output_directory directory)
  foreach(target IN LISTS ARGN)
    set_target_properties(${target} PROPERTIES PREFIX "" RUNTIME_OUTPUT_DIRECTORY "${directory}")
    foreach(config DEBUG RELEASE RELWITHDEBINFO MINSIZEREL)
      set_target_properties(${target} PROPERTIES RUNTIME_OUTPUT_DIRECTORY_${config} "${directory}")
    endforeach()
  endforeach()
endfunction()

# Executables use wide entry points (wmain / wWinMain).
function(ark_wide_entry_point)
  if(MINGW)
    foreach(target IN LISTS ARGN)
      target_link_options(${target} PRIVATE -municode)
    endforeach()
  endif()
endfunction()

# ---------------------------------------------------------------------------
# Sources. The globs mirror build.ps1 so both builds always agree.
# ---------------------------------------------------------------------------
file(GLOB ARK_CORE_SOURCES CONFIGURE_DEPENDS src/core/*.cpp)
file(GLOB ARK_NATIVE_HOOK_SOURCES CONFIGURE_DEPENDS src/core/native_hook*.cpp)
set(ARK_CORE_ENTRY_SOURCES ${ARK_CORE_SOURCES})
list(FILTER ARK_CORE_ENTRY_SOURCES INCLUDE REGEX "/(framework|overlay[^/]*)\\.cpp$")
set(ARK_PLUGIN_RUNTIME_SOURCES ${ARK_CORE_SOURCES})
list(REMOVE_ITEM ARK_PLUGIN_RUNTIME_SOURCES ${ARK_CORE_ENTRY_SOURCES} ${ARK_NATIVE_HOOK_SOURCES})
file(GLOB ARK_LOADER_SOURCES CONFIGURE_DEPENDS src/loader/*.cpp)
file(GLOB ARK_BOOTSTRAP_SOURCES CONFIGURE_DEPENDS src/bootstrap/*.c)
file(GLOB ARK_DAMAGE_METER_SOURCES CONFIGURE_DEPENDS plugins/damage_meter/*.cpp plugins/common/*.cpp)
file(GLOB ARK_TEST_HOST_SOURCES CONFIGURE_DEPENDS tests/host/*.cpp)

# ---------------------------------------------------------------------------
# Third-party libraries
# ---------------------------------------------------------------------------
add_library(ark_headers INTERFACE)
target_include_directories(ark_headers INTERFACE include "${IMGUI_DIR}")
target_compile_definitions(ark_headers INTERFACE
  UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN IMGUI_USER_CONFIG="ark/imgui_config.h")

if(NOT ARK_BROWSER_ONLY)
  add_library(ArkImGui SHARED
    "${IMGUI_DIR}/imgui.cpp"
    "${IMGUI_DIR}/imgui_draw.cpp"
    "${IMGUI_DIR}/imgui_tables.cpp"
    "${IMGUI_DIR}/imgui_widgets.cpp"
    "${IMGUI_DIR}/backends/imgui_impl_dx11.cpp"
    "${IMGUI_DIR}/backends/imgui_impl_win32.cpp")
  target_compile_definitions(ArkImGui PRIVATE ARK_IMGUI_BUILD)
  target_link_libraries(ArkImGui PUBLIC ark_headers PRIVATE d3d11 dxgi dwmapi gdi32 user32)
endif()
add_library(ark_minhook STATIC
  "${MINHOOK_DIR}/src/buffer.c"
  "${MINHOOK_DIR}/src/hook.c"
  "${MINHOOK_DIR}/src/trampoline.c"
  "${MINHOOK_DIR}/src/hde/hde64.c")
target_include_directories(ark_minhook PUBLIC "${MINHOOK_DIR}/include")
target_compile_definitions(ark_minhook PRIVATE NOMINMAX WIN32_LEAN_AND_MEAN)

# ---------------------------------------------------------------------------
# Framework
# ---------------------------------------------------------------------------
add_library(ark_native_hooks OBJECT ${ARK_NATIVE_HOOK_SOURCES})
target_link_libraries(ark_native_hooks PRIVATE ark_headers ark_minhook)

add_library(ark_plugin_runtime OBJECT ${ARK_PLUGIN_RUNTIME_SOURCES})
target_link_libraries(ark_plugin_runtime PRIVATE ark_headers ark_minhook)

if(ARK_BROWSER_ONLY)
  list(FILTER ARK_CORE_ENTRY_SOURCES EXCLUDE REGEX "/overlay_")
  list(FILTER ARK_DAMAGE_METER_SOURCES EXCLUDE REGEX "/meter_panel[.]cpp$")
endif()
add_library(ArkFramework SHARED
  ${ARK_CORE_ENTRY_SOURCES}
  $<TARGET_OBJECTS:ark_plugin_runtime>
  $<TARGET_OBJECTS:ark_native_hooks>)
target_link_libraries(ArkFramework PRIVATE ${ARK_GUI_LIB} ark_headers ark_minhook d3d11 dxgi user32 gdi32)

add_executable(ArkFrameworkLoader ${ARK_LOADER_SOURCES})
target_link_libraries(ArkFrameworkLoader PRIVATE ark_headers user32 advapi32 shell32)
set(ARK_APP_SOURCES ${ARK_LOADER_SOURCES})
list(FILTER ARK_APP_SOURCES EXCLUDE REGEX "/main\\.cpp$")
add_executable(ArkFrameworkApp WIN32 src/app/main.cpp ${ARK_APP_SOURCES})
set_target_properties(ArkFrameworkApp PROPERTIES OUTPUT_NAME ArkFramework PDB_NAME ArkFrameworkApp)
target_link_libraries(ArkFrameworkApp PRIVATE ark_headers user32 advapi32 shell32)
ark_output_directory("${ARK_DIST_DIRECTORY}" ArkFrameworkApp)
ark_wide_entry_point(ArkFrameworkApp)
if(MINGW)
  # Zig accepts -mwindows but defaults to the console PE subsystem without this flag.
  target_link_options(ArkFrameworkApp PRIVATE "-Wl,--subsystem,windows")
endif()

add_library(ArkBootstrap SHARED ${ARK_BOOTSTRAP_SOURCES})
target_link_libraries(ArkBootstrap PRIVATE user32)

add_executable(ArkFrameworkHost WIN32 ${ARK_TEST_HOST_SOURCES})
target_link_libraries(ArkFrameworkHost PRIVATE ark_headers d3d11 dxgi user32 gdi32)

ark_output_directory("${ARK_DIST_DIRECTORY}" ArkFramework ArkFrameworkLoader ArkBootstrap
  ArkFrameworkHost)
ark_wide_entry_point(ArkFrameworkLoader ArkFrameworkHost)

# ---------------------------------------------------------------------------
# Plugins
add_subdirectory(src/resources)
foreach(part IN ITEMS html css)
  set(asset "${CMAKE_CURRENT_SOURCE_DIR}/src/web/workbench.${part}")
  set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${asset}")
  file(READ "${asset}" WEB_${part})
endforeach()
# Keep a single nonce-bearing script in the standalone EXE. Bootstrap runs last.
set(WEB_js "\"use strict\";\n")
set(ui_dir "${CMAKE_CURRENT_SOURCE_DIR}/src/web/ui")
file(GLOB ui_sources CONFIGURE_DEPENDS "${ui_dir}/*.vue" "${ui_dir}/*.ts" "${ui_dir}/*.json")
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS ${ui_sources})
find_program(ARK_NPM NAMES npm.cmd npm REQUIRED)
if(NOT EXISTS "${ui_dir}/node_modules/.bin/vite" OR
   "${ui_dir}/package-lock.json" IS_NEWER_THAN "${ui_dir}/node_modules/.package-lock.json")
  execute_process(COMMAND "${ARK_NPM}" ci --ignore-scripts --no-audit --no-fund
    WORKING_DIRECTORY "${ui_dir}" COMMAND_ERROR_IS_FATAL ANY)
endif()
execute_process(COMMAND "${ARK_NPM}" run build WORKING_DIRECTORY "${ui_dir}" COMMAND_ERROR_IS_FATAL ANY)
file(READ "${ui_dir}/dist/shell.js" ui_js)
file(READ "${ui_dir}/dist/shell.css" ui_css)
string(APPEND WEB_js "${ui_js}\n")
string(APPEND WEB_css "\n${ui_css}")
install(FILES "${ui_dir}/VUE-LICENSE.txt" DESTINATION licenses COMPONENT Web)
foreach(part IN ITEMS api state i18n rules draft stage training roster analysis battle workbench)
  set(asset "${CMAKE_CURRENT_SOURCE_DIR}/src/web/${part}.js")
  set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${asset}")
  file(READ "${asset}" source_js)
  string(APPEND WEB_js "// ${part}.js\n${source_js}\n")
endforeach()
configure_file(src/web/page.cpp.in web_page.cpp @ONLY)
add_library(ark_web STATIC src/web/host.cpp "${CMAKE_CURRENT_BINARY_DIR}/web_page.cpp")
target_include_directories(ark_web PUBLIC src/web PRIVATE third_party/cpp-httplib-0.70.0)
target_compile_definitions(ark_web PRIVATE NOMINMAX WIN32_LEAN_AND_MEAN _WIN32_WINNT=0x0a00)
target_link_libraries(ark_web PRIVATE ark_resources ws2_32 bcrypt crypt32 shell32 user32)
set(ARK_WEB_PROVIDER_DIR "" CACHE PATH "Optional source directory providing ark_stage_provider")
if(ARK_WEB_PROVIDER_DIR)
  add_subdirectory("${ARK_WEB_PROVIDER_DIR}" stage-provider)
  target_compile_definitions(ark_web PRIVATE ARK_STAGE_PROVIDER)
  target_link_libraries(ark_web PRIVATE ark_stage_provider)
endif()
target_link_libraries(ArkFrameworkApp PRIVATE ark_web)
install(FILES third_party/cpp-httplib-0.70.0/LICENSE DESTINATION licenses RENAME cpp-httplib.txt COMPONENT Web)
install(FILES "$<TARGET_FILE:ArkFrameworkApp>" DESTINATION . COMPONENT Web EXCLUDE_FROM_ALL)
install(FILES LICENSE DESTINATION . COMPONENT Web EXCLUDE_FROM_ALL)


if(NOT ARK_BROWSER_ONLY)
  ark_output_directory("${ARK_DIST_DIRECTORY}" ArkImGui)
  add_library(workspace SHARED plugins/workspace/plugin.cpp plugins/workspace/overlay_layout.cpp
      plugins/workspace/resource_browser.cpp)
  target_link_libraries(workspace PRIVATE ark_headers ArkImGui ark_resources)
  ark_output_directory("${ARK_DIST_DIRECTORY}/plugins" workspace)

endif()
add_library(damage_meter SHARED ${ARK_DAMAGE_METER_SOURCES})
target_link_libraries(damage_meter PRIVATE ark_headers ${ARK_GUI_LIB} user32)
ark_output_directory("${ARK_DIST_DIRECTORY}/plugins" damage_meter)

# Only the daily entry point and the runtime are distributed. Test hosts,
# diagnostic utilities and any third-party plugins stay in the build tree.
install(FILES "$<TARGET_FILE:ArkFrameworkApp>" DESTINATION .)
if(NOT ARK_BROWSER_ONLY)
  install(FILES "$<TARGET_FILE:ArkImGui>" DESTINATION runtime)
  install(FILES "$<TARGET_FILE:workspace>" DESTINATION runtime/plugins)
endif()
install(FILES "$<TARGET_FILE:ArkFramework>"
  "$<TARGET_FILE:ArkBootstrap>" DESTINATION runtime)
install(FILES "$<TARGET_FILE:damage_meter>" DESTINATION runtime/plugins)
install(FILES LICENSE DESTINATION .)
install(FILES "${IMGUI_DIR}/LICENSE.txt" DESTINATION licenses RENAME Dear-ImGui.txt)
install(FILES "${MINHOOK_DIR}/LICENSE.txt" DESTINATION licenses RENAME MinHook.txt)

# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------
include(CTest)
if(BUILD_TESTING)
  find_program(ARK_NODE_EXECUTABLE node)
  if(ARK_NODE_EXECUTABLE)
    add_test(NAME web_rules COMMAND "${ARK_NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_rules.cjs")
    add_test(NAME web_intel COMMAND "${ARK_NODE_EXECUTABLE}" --experimental-strip-types
      "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_intel.mjs")
    add_test(NAME web_metrics COMMAND "${ARK_NODE_EXECUTABLE}" --experimental-strip-types
      "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_metrics.mjs")
    add_test(NAME web_stage_search COMMAND "${ARK_NODE_EXECUTABLE}" --experimental-strip-types
      "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_stage_search.mjs")
  endif()
  add_executable(web_host_tests tests/web_host.cpp)
  target_link_libraries(web_host_tests PRIVATE ark_web)
  find_package(Python3 QUIET COMPONENTS Interpreter)
  if(Python3_Interpreter_FOUND)
    if(ARK_BROWSER_ONLY)
      add_test(NAME web_runtime COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_runtime.py" "$<TARGET_FILE_DIR:ArkFrameworkApp>")
    endif()
    add_test(NAME app_modes COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/app_modes.py" "$<TARGET_FILE:ArkFrameworkApp>" "${ARK_BROWSER_ONLY}")
    add_test(NAME web_host COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_host.py" "$<TARGET_FILE:web_host_tests>")
    add_test(NAME web_single COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_single.py" "$<TARGET_FILE:web_host_tests>")
    set_tests_properties(web_host web_single PROPERTIES TIMEOUT 35)
  endif()
  add_library(ark_test_headers INTERFACE)
  target_include_directories(ark_test_headers INTERFACE src/core tests/fixtures)
  target_link_libraries(ark_test_headers INTERFACE ark_headers)

  add_executable(resource_catalog_tests tests/resource_catalog_tests.cpp)
  target_link_libraries(resource_catalog_tests PRIVATE ark_resources)
  add_test(NAME resource_catalog COMMAND resource_catalog_tests)
  if(NOT ARK_BROWSER_ONLY)
    add_executable(portrait_gpu_tests tests/portrait_gpu_tests.cpp)
    target_link_libraries(portrait_gpu_tests PRIVATE ark_headers ArkImGui d3d11)
    ark_output_directory("${ARK_TEST_DIRECTORY}" portrait_gpu_tests)
    add_dependencies(portrait_gpu_tests resource_browser_tests)
    add_test(NAME portrait_gpu COMMAND portrait_gpu_tests)
  endif()
  add_executable(portrait_tests tests/portrait_tests.cpp)
  target_link_libraries(portrait_tests PRIVATE ark_resources)
  add_test(NAME portrait_decode COMMAND portrait_tests)
  add_executable(workspace_tests tests/workspace_tests.cpp)
  target_link_libraries(workspace_tests PRIVATE ark_headers)
  if(NOT ARK_BROWSER_ONLY)
    add_executable(resource_browser_tests tests/resource_browser_tests.cpp)
    target_link_libraries(resource_browser_tests PRIVATE ark_headers ArkImGui)
    add_dependencies(resource_browser_tests workspace)
    ark_output_directory("${ARK_TEST_DIRECTORY}" resource_browser_tests)
    add_custom_command(TARGET resource_browser_tests POST_BUILD COMMAND ${CMAKE_COMMAND} -E
      copy_if_different "$<TARGET_FILE:ArkImGui>" "$<TARGET_FILE_DIR:resource_browser_tests>")
    add_test(NAME resource_browser COMMAND resource_browser_tests "$<TARGET_FILE:workspace>" "${ARK_TEST_DIRECTORY}")
    add_executable(workspace_ui_tests tests/workspace_ui_tests.cpp plugins/workspace/overlay_layout.cpp)
    target_link_libraries(workspace_ui_tests PRIVATE ark_headers ArkImGui)
    ark_output_directory("${ARK_TEST_DIRECTORY}" workspace_ui_tests)
    ark_wide_entry_point(workspace_ui_tests)
    add_custom_command(TARGET workspace_ui_tests POST_BUILD
      COMMAND ${CMAKE_COMMAND} -E copy_if_different
        "$<TARGET_FILE:ArkImGui>" "$<TARGET_FILE_DIR:workspace_ui_tests>")
    add_test(NAME workspace_interaction COMMAND workspace_ui_tests)
  endif()
  add_executable(damage_meter_tests tests/damage_meter_tests.cpp)
  target_link_libraries(damage_meter_tests PRIVATE ark_headers)

  add_executable(lifecycle_tests tests/lifecycle_tests.cpp
    $<TARGET_OBJECTS:ark_plugin_runtime> $<TARGET_OBJECTS:ark_native_hooks>)
  target_link_libraries(lifecycle_tests PRIVATE ark_test_headers ark_minhook)

  add_executable(native_hook_tests tests/native_hook_tests.cpp $<TARGET_OBJECTS:ark_native_hooks>)
  target_link_libraries(native_hook_tests PRIVATE ark_test_headers ark_minhook)

  add_library(fixture SHARED tests/fixtures/fixture_plugin.cpp)
  add_library(bad_abi SHARED tests/fixtures/fixture_plugin.cpp)
  target_compile_definitions(bad_abi PRIVATE TEST_BAD_ABI)
  set(ark_fixtures fixture bad_abi)

  # One real DLL per FIXTURE_KIND (1..12), in this order.
  set(service_fixtures provider consumer intermediate indirect undeclared cycle_a cycle_b
    missing_dependency unsafe_dependency failed_init lifetime_provider failed_init_refuse)
  set(fixture_kind 0)
  foreach(fixture_name IN LISTS service_fixtures)
    math(EXPR fixture_kind "${fixture_kind} + 1")
    add_library(${fixture_name} SHARED tests/fixtures/lifecycle_service_fixture.cpp)
    target_compile_definitions(${fixture_name} PRIVATE FIXTURE_KIND=${fixture_kind})
    list(APPEND ark_fixtures ${fixture_name})
  endforeach()
  add_library(consumer_updated SHARED tests/fixtures/lifecycle_service_fixture.cpp)
  target_compile_definitions(consumer_updated PRIVATE FIXTURE_KIND=2 FIXTURE_ADDED_DEPENDENCY)
  add_library(native_hook_fixture SHARED tests/fixtures/native_hook_fixture.cpp)
  list(APPEND ark_fixtures consumer_updated native_hook_fixture)

  foreach(fixture_target IN LISTS ark_fixtures)
    target_link_libraries(${fixture_target} PRIVATE ark_test_headers)
  endforeach()
  ark_output_directory("${ARK_TEST_DIRECTORY}" workspace_tests damage_meter_tests lifecycle_tests native_hook_tests
    ${ark_fixtures})
  ark_wide_entry_point(workspace_tests damage_meter_tests lifecycle_tests native_hook_tests)

  add_test(NAME workspace_grid COMMAND workspace_tests)
  add_test(NAME app_runtime_check COMMAND ArkFrameworkApp --check)
  add_test(NAME app_status_console COMMAND ArkFrameworkApp --check-console)
  add_test(NAME damage_meter_model COMMAND damage_meter_tests)
  add_test(NAME plugin_lifecycle COMMAND lifecycle_tests "${ARK_TEST_DIRECTORY}")
  add_test(NAME plugin_reload_queue COMMAND lifecycle_tests --reload-check "$<TARGET_FILE:fixture>")
  set_tests_properties(plugin_reload_queue PROPERTIES TIMEOUT 40)
  add_test(NAME native_hook_lifetime COMMAND native_hook_tests "${ARK_TEST_DIRECTORY}")
  add_test(NAME graphical_plugin_lifecycle COMMAND ArkFrameworkHost --self-test)
  set_tests_properties(graphical_plugin_lifecycle PROPERTIES TIMEOUT 75 RUN_SERIAL TRUE)
endif()

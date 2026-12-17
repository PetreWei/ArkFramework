add_test(NAME web_rules COMMAND "${ARK_NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_rules.cjs")
add_test(NAME web_transport COMMAND "${ARK_NODE_EXECUTABLE}" --experimental-strip-types
  "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_transport.mjs")
add_test(NAME web_intel COMMAND "${ARK_NODE_EXECUTABLE}" --experimental-strip-types
  "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_intel.mjs")
add_test(NAME web_metrics COMMAND "${ARK_NODE_EXECUTABLE}" --experimental-strip-types
  "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_metrics.mjs")
add_test(NAME web_stage_search COMMAND "${ARK_NODE_EXECUTABLE}" --experimental-strip-types
  "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_stage_search.mjs")
add_executable(web_host_tests tests/web_host.cpp)
target_link_libraries(web_host_tests PRIVATE ark_web ark_loader ark_headers)
ark_output_directory("${ARK_TEST_DIRECTORY}" web_host_tests)
set(ARK_TEST_COMPANION "" CACHE FILEPATH "Optional independently built workspace DLL for integration tests")
if(ARK_TEST_COMPANION)
  set(companion_host "${CMAKE_BINARY_DIR}/integration/web_host_tests.exe")
  set(companion_dll "${CMAKE_BINARY_DIR}/integration/ArkWorkspace.dll")
  add_custom_command(OUTPUT "${companion_host}" "${companion_dll}"
    COMMAND "${CMAKE_COMMAND}" -E make_directory "${CMAKE_BINARY_DIR}/integration"
    COMMAND "${CMAKE_COMMAND}" -E copy_if_different "$<TARGET_FILE:web_host_tests>" "${companion_host}"
    COMMAND "${CMAKE_COMMAND}" -E copy_if_different "${ARK_TEST_COMPANION}" "${companion_dll}"
    DEPENDS web_host_tests "${ARK_TEST_COMPANION}" VERBATIM)
  add_custom_target(workspace_fixture ALL DEPENDS "${companion_host}" "${companion_dll}")
endif()
find_package(Python3 QUIET COMPONENTS Interpreter)
if(Python3_Interpreter_FOUND)
  add_test(NAME catalog_rules COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/catalog_rules.py")
  add_test(NAME release_manifest COMMAND "${Python3_EXECUTABLE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/tests/verify_release.py" "${CMAKE_COMMAND}")
  add_test(NAME install_layout COMMAND "${Python3_EXECUTABLE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/tests/install_layout.py" "${CMAKE_COMMAND}" "${CMAKE_BINARY_DIR}" "$<CONFIG>")
  add_test(NAME runtime_migration COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/migrate_runtime.py" "${CMAKE_COMMAND}")
  add_test(NAME web_runtime COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_runtime.py" "$<TARGET_FILE_DIR:ArkFrameworkApp>")
  add_test(NAME runtime_layout COMMAND "${Python3_EXECUTABLE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/tests/runtime_layout.py" "$<TARGET_FILE:ArkFrameworkApp>")
  add_test(NAME app_modes COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/app_modes.py" "$<TARGET_FILE:ArkFrameworkApp>")
  add_test(NAME web_host COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_host.py" "$<TARGET_FILE:web_host_tests>")
  add_test(NAME offline_catalog COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/offline_catalog.py" "$<TARGET_FILE:web_host_tests>")
  add_test(NAME web_single COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_single.py" "$<TARGET_FILE:web_host_tests>")
  add_test(NAME web_connect COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/web_connect.py" "$<TARGET_FILE:web_host_tests>")
  set_tests_properties(web_host web_single PROPERTIES TIMEOUT 35)
  set_tests_properties(web_connect PROPERTIES TIMEOUT 20)
  if(ARK_TEST_COMPANION AND EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/../ArknightsGameData/zh_CN/gamedata/excel/stage_table.json")
    add_test(NAME workspace_mock COMMAND "${Python3_EXECUTABLE}"
      "${CMAKE_CURRENT_SOURCE_DIR}/tests/workspace_mock.py" "${companion_host}" "${CMAKE_CURRENT_BINARY_DIR}")
    set_tests_properties(workspace_mock PROPERTIES TIMEOUT 40)
  endif()
endif()

set(ARK_BROWSER_TEST_DATA "" CACHE PATH "Optional indexed data for isolated browser fixtures")
option(ARK_INTEGRATION "Require local provider and browser tests" OFF)
if(ARK_INTEGRATION)
  if(NOT Python3_Interpreter_FOUND OR NOT EXISTS "${ARK_TEST_COMPANION}" OR
     NOT EXISTS "${ARK_BROWSER_TEST_DATA}/resource-index.tsv" OR
     NOT EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/../ArknightsGameData/zh_CN/gamedata/excel/stage_table.json")
    message(FATAL_ERROR "Missing integration prerequisites. See README.md for the provider, data and Python setup.")
  endif()
  add_test(NAME workspace_pair COMMAND "${Python3_EXECUTABLE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/tests/workspace_pair.py" "$<TARGET_FILE:ArkFrameworkApp>"
    "${ARK_TEST_COMPANION}" "${ARK_BROWSER_TEST_DATA}")
  add_test(NAME squad_contract COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/squad_contract.py")
endif()
if(ARK_BROWSER_TEST_DATA AND ARK_TEST_COMPANION)
  foreach(fixture connection retry settings capacity tactics)
    add_test(NAME browser_${fixture} COMMAND "${ARK_NODE_EXECUTABLE}"
      "${CMAKE_CURRENT_SOURCE_DIR}/tests/browser_fixture.cjs"
      "${companion_host}" "${ARK_BROWSER_TEST_DATA}" "${fixture}")
    set_tests_properties(browser_${fixture} PROPERTIES TIMEOUT 120 RUN_SERIAL TRUE LABELS browser)
  endforeach()
endif()

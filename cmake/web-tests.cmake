add_test(NAME developer_cli COMMAND "${ARK_NODE_EXECUTABLE}" --test "${CMAKE_CURRENT_SOURCE_DIR}/tests/app/cli.test.cjs")
add_test(NAME web_rules COMMAND "${ARK_NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/web/web_rules.cjs")
add_test(NAME web_transport COMMAND "${ARK_NODE_EXECUTABLE}" --experimental-strip-types
  "${CMAKE_CURRENT_SOURCE_DIR}/tests/web/web_transport.mjs")
add_test(NAME web_intel COMMAND "${ARK_NODE_EXECUTABLE}" --experimental-strip-types
  "${CMAKE_CURRENT_SOURCE_DIR}/tests/web/web_intel.mjs")
add_test(NAME web_metrics COMMAND "${ARK_NODE_EXECUTABLE}" --experimental-strip-types
  "${CMAKE_CURRENT_SOURCE_DIR}/tests/web/web_metrics.mjs")
add_test(NAME web_stage_search COMMAND "${ARK_NODE_EXECUTABLE}" --experimental-strip-types
  "${CMAKE_CURRENT_SOURCE_DIR}/tests/web/web_stage_search.mjs")
add_executable(web_host_tests tests/web/web_host.cpp "${icon_resource}")
target_link_libraries(web_host_tests PRIVATE ark_web ark_broker ark_headers)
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
add_test(NAME app_modes COMMAND "${CMAKE_COMMAND}" "-DAPP=$<TARGET_FILE:ArkFrameworkApp>"
  -P "${CMAKE_CURRENT_SOURCE_DIR}/tests/app/app_modes.cmake")
add_test(NAME verify_battle COMMAND "${ARK_NODE_EXECUTABLE}" --experimental-strip-types
  "${CMAKE_CURRENT_SOURCE_DIR}/tests/integration/verify-battle.mjs")
find_package(Python3 QUIET COMPONENTS Interpreter)
if(Python3_Interpreter_FOUND)
  add_test(NAME catalog_rules COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/resources/catalog_rules.py")
  add_test(NAME release_manifest COMMAND "${Python3_EXECUTABLE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/tests/app/verify_release.py" "${CMAKE_COMMAND}")
  add_test(NAME install_layout COMMAND "${Python3_EXECUTABLE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/tests/app/install_layout.py" "${CMAKE_COMMAND}" "${CMAKE_BINARY_DIR}" "$<CONFIG>" "$<TARGET_EXISTS:ArkAnalytics>")
  add_test(NAME runtime_migration COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/app/migrate_runtime.py" "${CMAKE_COMMAND}")
  add_test(NAME web_runtime COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/web/web_runtime.py" "$<TARGET_FILE_DIR:ArkFrameworkApp>")
  add_test(NAME runtime_layout COMMAND "${Python3_EXECUTABLE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/tests/app/runtime_layout.py" "$<TARGET_FILE:ArkFrameworkApp>")
  add_test(NAME web_host COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/web/web_host.py" "$<TARGET_FILE:web_host_tests>")
  add_test(NAME offline_catalog COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/web/offline_catalog.py" "$<TARGET_FILE:web_host_tests>")
  set_tests_properties(web_host PROPERTIES TIMEOUT 35)
endif()
foreach(name web_single web_connect)
  add_test(NAME ${name} COMMAND "${ARK_NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/web/${name}.mjs" "$<TARGET_FILE:web_host_tests>")
  set_tests_properties(${name} PROPERTIES TIMEOUT 35)
endforeach()
if(ARK_TEST_COMPANION AND EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/../ArknightsGameData/zh_CN/gamedata/excel/stage_table.json")
  add_test(NAME workspace_mock COMMAND "${ARK_NODE_EXECUTABLE}" --experimental-sqlite
    "${CMAKE_CURRENT_SOURCE_DIR}/tests/integration/workspace_mock.mjs" "${companion_host}" "${CMAKE_CURRENT_BINARY_DIR}")
  set_tests_properties(workspace_mock PROPERTIES TIMEOUT 40)
endif()

set(ARK_BROWSER_TEST_DATA "" CACHE PATH "Optional indexed data for isolated browser fixtures")
option(ARK_INTEGRATION "Require local provider and browser tests" OFF)
if(ARK_INTEGRATION)
  if(NOT EXISTS "${ARK_TEST_COMPANION}" OR
     NOT EXISTS "${ARK_BROWSER_TEST_DATA}/resource-index.tsv" OR
     NOT EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/../ArknightsGameData/zh_CN/gamedata/excel/stage_table.json")
    message(FATAL_ERROR "Missing integration prerequisites. See README.md for the provider and data setup.")
  endif()
  if(Python3_Interpreter_FOUND)
    add_test(NAME workspace_pair COMMAND "${Python3_EXECUTABLE}"
      "${CMAKE_CURRENT_SOURCE_DIR}/tests/integration/workspace_pair.py" "$<TARGET_FILE:ArkFrameworkApp>"
      "${ARK_TEST_COMPANION}" "${ARK_BROWSER_TEST_DATA}")
    add_test(NAME squad_contract COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/integration/squad_contract.py")
  endif()
endif()
if(ARK_BROWSER_TEST_DATA AND ARK_TEST_COMPANION)
  add_test(NAME browser_badge COMMAND "${ARK_NODE_EXECUTABLE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/tests/browser/browser_badge.mjs" "${companion_host}" "${CMAKE_BINARY_DIR}" "${ARK_BROWSER_TEST_DATA}")
  set_tests_properties(browser_badge PROPERTIES TIMEOUT 60 RUN_SERIAL TRUE LABELS browser)
  foreach(fixture connection retry settings capacity tactics inspection)
    add_test(NAME browser_${fixture} COMMAND "${ARK_NODE_EXECUTABLE}"
      "${CMAKE_CURRENT_SOURCE_DIR}/tests/browser/browser_fixture.cjs"
      "${companion_host}" "${ARK_BROWSER_TEST_DATA}" "${fixture}")
    set_tests_properties(browser_${fixture} PROPERTIES TIMEOUT 120 RUN_SERIAL TRUE LABELS browser)
  endforeach()
endif()

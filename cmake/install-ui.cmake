cmake_minimum_required(VERSION 3.22)
# Presets share node_modules but have separate Ninja logs. Serialize npm ci
# and avoid invalidating other builds when the locked dependencies match.
set(ui "${CMAKE_CURRENT_LIST_DIR}/../src/web/ui")
file(LOCK "${ui}/dist/npm.lock" TIMEOUT 180)
file(SHA256 "${ui}/package.json" manifest)
file(SHA256 "${ui}/package-lock.json" lock)
set(stamp "${ui}/node_modules/.ark-installed")
if(EXISTS "${stamp}" AND EXISTS "${ui}/node_modules/vite/bin/vite.js"
    AND EXISTS "${ui}/node_modules/vue-tsc/bin/vue-tsc.js")
  file(READ "${stamp}" installed)
  if(installed STREQUAL "${manifest}:${lock}")
    return()
  endif()
endif()
execute_process(COMMAND "${node}" "${npm}" ci --ignore-scripts --no-audit --no-fund
  WORKING_DIRECTORY "${ui}" COMMAND_ERROR_IS_FATAL ANY)
file(WRITE "${stamp}" "${manifest}:${lock}")

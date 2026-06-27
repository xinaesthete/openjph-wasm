cmake_minimum_required(VERSION 3.10.0)

set(CMAKE_SYSTEM_NAME Generic)

project(openjph_wasm DESCRIPTION "OpenJPH (HTJ2K) WASM with multi-component encode+decode" LANGUAGES CXX)

# Path to the OpenJPH source tree (a git submodule by default).
set(OPENJPH_SRC "${CMAKE_CURRENT_SOURCE_DIR}/third_party/OpenJPH" CACHE PATH "OpenJPH source dir")

add_subdirectory("${OPENJPH_SRC}" openjph EXCLUDE_FROM_ALL)

add_executable(libopenjph "src/ojph_wrapper.cpp")

if (OJPH_DISABLE_SIMD)
else()
  target_compile_options(libopenjph PRIVATE -DOJPH_ENABLE_WASM_SIMD -msimd128)
endif()

set_target_properties(libopenjph PROPERTIES SUFFIX ".mjs")
target_link_options(libopenjph PRIVATE
  -fexceptions
  -sWASM=1
  -sEXPORT_ES6=1
  -sMODULARIZE=1
  -sENVIRONMENT=web,worker,node
  -sEXPORTED_FUNCTIONS=[_malloc,_free]
  -sEXPORTED_RUNTIME_METHODS=[ccall,cwrap,getValue,setValue,HEAP8,HEAPU8,HEAP16,HEAPU16,HEAP32,HEAPU32,writeArrayToMemory]
  -sNO_EXIT_RUNTIME=1
  -sALLOW_MEMORY_GROWTH=1
  -sINITIAL_MEMORY=134217728
)
target_link_libraries(libopenjph PRIVATE openjph)

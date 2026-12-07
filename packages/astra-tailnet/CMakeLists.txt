cmake_minimum_required(VERSION 3.22)

project(AstraTailnet VERSION 1.0 LANGUAGES CXX C)

set(CMAKE_MODULE_PATH ${CMAKE_BINARY_DIR} ${CMAKE_MODULE_PATH})
set(CMAKE_PREFIX_PATH ${CMAKE_BINARY_DIR} ${CMAKE_PREFIX_PATH})
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

find_package(Apmf REQUIRED)
find_package(Kepler REQUIRED)
find_package(turbomoduleAPI CONFIG REQUIRED)

# The tunnel itself is a Rust static library (built on tailscale-rs) that is not
# part of this repository. The app links the prebuilt module in dist/, so
# rebuilding this package is only needed when the tunnel changes, and needs
# that library placed in rust-lib/<arch>/.
set(ASTRA_TAILNET_RUST_LIB
    ${CMAKE_CURRENT_SOURCE_DIR}/rust-lib/${CMAKE_SYSTEM_PROCESSOR}/libastra_tailnet.a)
if(NOT EXISTS ${ASTRA_TAILNET_RUST_LIB})
  message(FATAL_ERROR "Missing ${ASTRA_TAILNET_RUST_LIB}. The app does not need it: it uses the prebuilt module in dist/.")
endif()
add_library(astra_tailnet_rust STATIC IMPORTED)
set_target_properties(astra_tailnet_rust PROPERTIES IMPORTED_LOCATION ${ASTRA_TAILNET_RUST_LIB})

kepler_add_turbo_module_library(
  AstraTailnet
  SHARED
  kepler/turbo-modules/AstraTailnet.cpp
  kepler/turbo-modules/AstraTailnet.h
  kepler/AutoLinkInit.cpp
)

target_include_directories(AstraTailnet PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/include)
# Keep the build machine's folders out of the published module.
target_compile_options(AstraTailnet PRIVATE
  -ffile-prefix-map=${CMAKE_CURRENT_SOURCE_DIR}=astra-tailnet)
target_link_libraries(AstraTailnet PRIVATE astra_tailnet_rust pthread dl m)
# Drop unused Rust code and keep its symbols out of the module's exports.
target_link_options(AstraTailnet PRIVATE -Wl,--gc-sections -Wl,--exclude-libs,ALL -Wl,-s)
install(TARGETS AstraTailnet)

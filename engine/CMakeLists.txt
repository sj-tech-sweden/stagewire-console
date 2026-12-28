# Builds the parts of QLC+ that the console needs (its engine and its sACN plugin), unmodified and
# without its interface, and the tests that run on them. test.py does all of it in one go.
cmake_minimum_required(VERSION 3.16)
project(stagewire_console_engine LANGUAGES C CXX)
set(QLC_SRC "${CMAKE_CURRENT_SOURCE_DIR}/qlcplus" CACHE PATH "QLC+ checkout")

set(RTMIDI_SRC "${CMAKE_CURRENT_SOURCE_DIR}/rtmidi" CACHE PATH "RtMidi checkout")

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_INCLUDE_CURRENT_DIR ON)
find_package(QT NAMES Qt6 REQUIRED COMPONENTS Core)
find_package(Qt6 REQUIRED COMPONENTS Core Gui LinguistTools Multimedia Network Qml Test WebSockets Widgets)
find_package(PkgConfig REQUIRED)

# What QLC+'s own top CMakeLists.txt sets before it adds these folders.
if(APPLE)
    set(iokit ON)
elseif(UNIX)
    set(udev ON)
endif()
set(DEVEL OFF)
set(INSTALL_ROOT "/")
include(${QLC_SRC}/variables.cmake)
if(WIN32)
    set(CMAKE_SHARED_LIBRARY_PREFIX "")
endif()
# QLC+ generates qlcconfig.h here instead of in its own tree, because this is the top project.
include_directories(BEFORE ${CMAKE_SOURCE_DIR}/engine/src)

add_subdirectory(${QLC_SRC}/hotplugmonitor qlc/hotplugmonitor EXCLUDE_FROM_ALL)
add_subdirectory(${QLC_SRC}/engine qlc/engine EXCLUDE_FROM_ALL)
add_subdirectory(${QLC_SRC}/plugins/E1.31 qlc/e131 EXCLUDE_FROM_ALL)
set_target_properties(e131 PROPERTIES LIBRARY_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/plugins
                                      RUNTIME_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/plugins)

add_subdirectory(${QLC_SRC}/plugins/artnet/src qlc/artnet EXCLUDE_FROM_ALL)
set_target_properties(artnet PROPERTIES LIBRARY_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/plugins
                                        RUNTIME_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/plugins)

# RtMidi reaches MIDI controllers. It is one file, built for the MIDI system of this computer.
add_library(rtmidi STATIC ${RTMIDI_SRC}/RtMidi.cpp)
set_target_properties(rtmidi PROPERTIES AUTOMOC OFF)
target_include_directories(rtmidi PUBLIC ${RTMIDI_SRC})
target_compile_definitions(rtmidi PUBLIC RTMIDI_DO_NOT_ENSURE_UNIQUE_PORTNAMES)
if(APPLE)
    target_compile_definitions(rtmidi PRIVATE RTMIDI_API_CORE)
    target_link_libraries(rtmidi PUBLIC "-framework CoreMIDI" "-framework CoreAudio" "-framework CoreFoundation")
elseif(WIN32)
    target_compile_definitions(rtmidi PRIVATE RTMIDI_API_WINMM)
    target_link_libraries(rtmidi PUBLIC winmm)
else()
    pkg_check_modules(ALSA REQUIRED IMPORTED_TARGET alsa)
    find_package(Threads REQUIRED)
    target_compile_definitions(rtmidi PRIVATE RTMIDI_API_ALSA)
    target_link_libraries(rtmidi PUBLIC PkgConfig::ALSA Threads::Threads)
endif()

add_executable(fake_midi console/fake_midi.cpp)
target_link_libraries(fake_midi PRIVATE rtmidi)

add_executable(console console/main.cpp)
target_link_libraries(console PRIVATE rtmidi qlcplusengine Qt6::Network Qt6::Qml Qt6::WebSockets)
target_include_directories(console PRIVATE ${QLC_SRC}/engine/src ${QLC_SRC}/plugins/interfaces)
add_dependencies(console e131 artnet)
if(APPLE)
    target_link_libraries(console PRIVATE "-framework Foundation" objc)
endif()

add_executable(output_test output-test/main.cpp)
target_link_libraries(output_test PRIVATE qlcplusengine Qt6::Network)
target_include_directories(output_test PRIVATE ${QLC_SRC}/engine/src)
add_dependencies(output_test e131)

add_executable(fader_test fader-test/main.cpp)
target_link_libraries(fader_test PRIVATE qlcplusengine Qt6::Network)
target_include_directories(fader_test PRIVATE ${QLC_SRC}/engine/src)

add_library(fakefader MODULE fader-test/fakefader.cpp ${QLC_SRC}/plugins/interfaces/qlcioplugin.cpp
                             ${QLC_SRC}/plugins/interfaces/qlcioplugin.h)
target_include_directories(fakefader PRIVATE ${QLC_SRC}/plugins/interfaces)
target_link_libraries(fakefader PRIVATE Qt6::Core Qt6::Network)
set_target_properties(fakefader PROPERTIES LIBRARY_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/fakefader
                                           RUNTIME_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/fakefader)
add_dependencies(fader_test fakefader)

if(WIN32) # timeBeginPeriod
    target_link_libraries(output_test PRIVATE winmm)
    target_link_libraries(fader_test PRIVATE winmm)
    target_link_libraries(console PRIVATE winmm)
endif()

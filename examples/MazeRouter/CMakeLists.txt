cmake_minimum_required(VERSION 3.14)
project(MazeRouter LANGUAGES CXX)
add_executable(maze_router Router.cpp)
target_compile_features(maze_router PRIVATE cxx_std_17)

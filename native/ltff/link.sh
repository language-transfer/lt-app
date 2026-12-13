#!/bin/bash
set -eu
target=${1:-arm64}
ndk="${ANDROID_NDK_HOME:-$PWD/android-ndk-r27d}/toolchains/llvm/prebuilt/linux-x86_64"
mkdir -p jni
cp "$ndk/sysroot/usr/include/jni.h" jni/
cc=gcc
if [ "$target" = arm64 ];then cc="$ndk/bin/aarch64-linux-android24-clang"; fi
"$cc" -O3 -fPIC -shared -I jni -I ff-$target -I ffmpeg-7.1.3 ltff.c -Wl,-soname,libltff.so -Wl,--exclude-libs,ALL -Wl,-z,max-page-size=16384 -Wl,--no-undefined -Wl,--start-group ff-$target/lib*/*.a -Wl,--end-group -lm -o ff-$target/libltff.so
if [ "$target" = arm64 ];then "$ndk/bin/llvm-strip" ff-arm64/libltff.so;fi

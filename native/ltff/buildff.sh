#!/bin/bash
set -eu
root=$PWD
target=${1:-arm64}
mkdir -p "ff-$target"
cd "ff-$target"
flags=(--disable-x86asm)
if [ "$target" = arm64 ];then
 bin="${ANDROID_NDK_HOME:-$root/android-ndk-r27d}/toolchains/llvm/prebuilt/linux-x86_64/bin"
 export PATH="$bin:$PATH"
 flags=(--arch=aarch64 --target-os=android --enable-cross-compile --cc=aarch64-linux-android24-clang --ar=llvm-ar --nm=llvm-nm --ranlib=llvm-ranlib --strip=llvm-strip)
fi
../ffmpeg-7.1.3/configure "${flags[@]}" --disable-everything --disable-autodetect --disable-programs --disable-doc --disable-avdevice --disable-avfilter --disable-swscale --disable-postproc --disable-network --disable-debug --enable-pic --enable-small --enable-protocol=file --enable-demuxer=mov --enable-decoder=aac,mp3float --enable-parser=aac,mpegaudio
make -j5

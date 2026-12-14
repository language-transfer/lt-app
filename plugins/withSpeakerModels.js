const { withDangerousMod } = require("@expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

module.exports = function withSpeakerModels(config) {
  return withDangerousMod(config, ["android", async (config) => {
    const project = config.modRequest.projectRoot;
    const main = path.join(config.modRequest.platformProjectRoot, "app/src/main");
    const ff = path.join(project, "native/ltff");
    const library = path.join(ff, "ff-arm64/libltff.so");
    if (fs.existsSync(library)) {
      const libs = path.join(main, "jniLibs/arm64-v8a");
      const notices = path.join(main, "assets/ffmpeg");
      fs.mkdirSync(libs, { recursive: true });
      fs.mkdirSync(notices, { recursive: true });
      fs.copyFileSync(library, path.join(libs, "libltff.so"));
      for (const file of ["NOTICE.txt", "COPYING.LGPLv2.1"]) {
        fs.copyFileSync(path.join(ff, file), path.join(notices, file));
      }
    }
    const source = path.join(config.modRequest.projectRoot, "speaker-models");
    const target = path.join(config.modRequest.platformProjectRoot, "app/src/main/assets/speaker-models");
    for (const model of ["embedding.onnx", "segmentation.onnx"]) {
      if (!fs.existsSync(path.join(source, model))) {
        console.warn("Speaker weights not provided; normal playback remains available. See docs/auto-pause.md.");
        return config;
      }
    }
    fs.mkdirSync(target, { recursive: true });
    for (const name of fs.readdirSync(source)) {
      fs.copyFileSync(path.join(source, name), path.join(target, name));
    }
    return config;
  }]);
};

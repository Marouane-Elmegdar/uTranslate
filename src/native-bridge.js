import { Capacitor } from "@capacitor/core";
import {
  Directory,
  Encoding,
  Filesystem,
} from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

function safeFilename(value) {
  return String(value || "utranslate_export.json")
    .replace(/[\\/:*?"<>|]+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 160);
}

async function writeJson(directory, path, content) {
  await Filesystem.writeFile({
    path,
    data: String(content ?? ""),
    directory,
    encoding: Encoding.UTF8,
    recursive: true,
  });
  return Filesystem.getUri({ directory, path });
}

window.UTranslateNative = {
  isNative: Capacitor.isNativePlatform(),
  platform: Capacitor.getPlatform(),

  async saveJson(filename, content) {
    const cleanName = safeFilename(filename);
    const path = `uTranslate/${cleanName}`;
    const result = await writeJson(Directory.Documents, path, content);
    return { filename: cleanName, uri: result.uri };
  },

  async shareJson(filename, content) {
    const cleanName = safeFilename(filename);
    const path = `uTranslate-share/${Date.now()}-${cleanName}`;
    const result = await writeJson(Directory.Cache, path, content);
    await Share.share({
      title: cleanName,
      text: "uTranslate final review JSON",
      url: result.uri,
      dialogTitle: "Share uTranslate JSON",
    });
    return { filename: cleanName, uri: result.uri };
  },
};

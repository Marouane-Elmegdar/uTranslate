import { Capacitor } from "@capacitor/core";
import {
  Directory,
  Encoding,
  Filesystem,
} from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { FilePicker } from "@capawesome/capacitor-file-picker";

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

  async pickJsonFile() {
    const result = await FilePicker.pickFiles({
      limit: 1,
      types: [
        "application/json",
        "application/octet-stream",
        "text/plain",
      ],
    });
    const file = result.files?.[0];
    if (!file) return null;
    const response = await fetch(file.webPath || file.path);
    if (!response.ok) throw new Error(`Could not read ${file.name || "JSON file"}`);
    return {
      name: file.name || "review-workspace.json",
      text: await response.text(),
    };
  },

  async autosaveJson(filename, content) {
    const cleanName = safeFilename(filename);
    const path = `uTranslate/autosave/${cleanName}`;
    const result = await writeJson(Directory.Documents, path, content);
    return { filename: cleanName, uri: result.uri };
  },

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

// Metro ne voit par défaut que le dossier app/ : on lui ouvre config/, partagé avec le serveur
// (contours des régions du Palmarès).
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, "../config")];
module.exports = config;

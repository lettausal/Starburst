const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('starburstDesktop', {
  isDesktop: true,
  platform: process.platform
});
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const ALLOWED_UPDATE_CHANNELS = new Set(['upd-status']);

contextBridge.exposeInMainWorld('decDesktop', {
  isElectron: true,
  platform: process.platform,
  apiBaseUrl: process.env.DEC_API_BASE_URL || 'http://127.0.0.1:8000',
  window: {
    minimize: () => ipcRenderer.invoke('win-min'),
    toggleMaximize: () => ipcRenderer.invoke('win-max'),
    close: () => ipcRenderer.invoke('win-close'),
    isMaximized: () => ipcRenderer.invoke('win-is-max'),
    onMaximizeChange: (callback) => {
      if (typeof callback !== 'function') return () => {};
      const handler = (_event, payload) => callback(Boolean(payload && payload.maximized));
      ipcRenderer.on('win-max-state', handler);
      return () => ipcRenderer.removeListener('win-max-state', handler);
    }
  },
  app: {
    getVersion: () => ipcRenderer.invoke('app-get-version')
  },
  updater: {
    getStatus: () => ipcRenderer.invoke('upd-state'),
    check: () => ipcRenderer.invoke('upd-check'),
    download: () => ipcRenderer.invoke('upd-download'),
    install: () => ipcRenderer.invoke('upd-install'),
    onStatus: (callback, channel = 'upd-status') => {
      if (typeof callback !== 'function' || !ALLOWED_UPDATE_CHANNELS.has(channel)) {
        return () => {};
      }
      const handler = (_event, data) => callback(data);
      ipcRenderer.on(channel, handler);
      return () => ipcRenderer.removeListener(channel, handler);
    }
  }
});
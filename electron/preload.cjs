const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', {
  isDesktop: true,
  openExternal: (url) => ipcRenderer.invoke('desktop:open-external', url),
  copyText: (text) => ipcRenderer.invoke('desktop:copy-text', text),
  getNetworkInfo: () => ipcRenderer.invoke('desktop:get-network-info'),
  setProxy: (config) => ipcRenderer.invoke('desktop:set-proxy', config),
  setWebServer: (config) => ipcRenderer.invoke('desktop:set-web-server', config),
  setSharedGasUrl: (gasUrl) => ipcRenderer.invoke('desktop:set-shared-gas-url', gasUrl),
});

/// <reference types="vite/client" />

import type {
  DesktopProxyConfig,
  DesktopWebServerConfig,
  DesktopWebServerStatus,
  LocalNetworkInterface,
} from './types';

interface DesktopAPI {
  isDesktop: boolean;
  openExternal: (url: string) => Promise<void>;
  copyText: (text: string) => Promise<boolean>;
  getNetworkInfo?: () => Promise<{
    interfaces: LocalNetworkInterface[];
    proxyConfig: DesktopProxyConfig;
    webServer?: DesktopWebServerStatus;
  }>;
  setProxy?: (config: DesktopProxyConfig) => Promise<DesktopProxyConfig>;
  setWebServer?: (config: DesktopWebServerConfig) => Promise<DesktopWebServerStatus>;
  setSharedGasUrl?: (gasUrl: string) => Promise<void>;
}

declare global {
  const __APP_MODE__: 'live' | 'test';
  const __IS_DESKTOP__: boolean;

  interface Window {
    desktopAPI?: DesktopAPI;
    __HOST_GAS_URL__?: string;
  }
}

export {};

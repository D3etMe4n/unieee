/// <reference types="vite/client" />

interface UnieeeRuntimeConfig {
  demoMode?: boolean;
}

declare global {
  interface Window {
    __UNIEEE_CONFIG__?: UnieeeRuntimeConfig;
  }
}

export {};

/// <reference lib="WebWorker" />
/// <reference types="vite/client" />
import { cleanupOutdatedCaches, precacheAndRoute } from '@vite-pwa/workbox-swkit/precaching';
import { clientsClaim } from '@vite-pwa/workbox-swkit/core';
import { NavigationRoute, registerRoute } from '@vite-pwa/workbox-swkit/routing';
import { NetworkFirst } from '@vite-pwa/workbox-swkit/strategies';

declare let self: ServiceWorkerGlobalScope;

// self.__WB_MANIFEST is default injection point
precacheAndRoute(self.__WB_MANIFEST);

// clean old assets
cleanupOutdatedCaches();

let allowlist: undefined | RegExp[];
if (import.meta.env.DEV) {
  allowlist = [/^\/$/];
}

// SSR pages are not precached, so cache navigation responses at runtime to allow work offline
registerRoute(new NavigationRoute(new NetworkFirst({ cacheName: 'pages', networkTimeoutSeconds: 3 }), { allowlist }));

self.skipWaiting();
clientsClaim();

import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const routes = {
  main: resolve(__dirname, 'index.html'),
  customerMenuMobile: resolve(__dirname, 'menu/mobile/index.html'),
  customerMenuDesktop: resolve(__dirname, 'menu/desktop/index.html'),
  dishDetails: resolve(__dirname, 'dish/index.html'),
  cart: resolve(__dirname, 'cart/index.html'),
  waiterRequest: resolve(__dirname, 'waiter-request/index.html'),
  waiterRequestSubmitted: resolve(__dirname, 'waiter-request/submitted/index.html'),
  waiterRequestStatus: resolve(__dirname, 'waiter-request/status/index.html'),
  orderConfirmation: resolve(__dirname, 'order-confirmation/index.html'),
  adminLogin: resolve(__dirname, 'admin/login/index.html'),
  adminDashboard: resolve(__dirname, 'admin/index.html'),
  adminLiveOrders: resolve(__dirname, 'admin/orders/index.html'),
  adminWaiterRequests: resolve(__dirname, 'admin/waiter-requests/index.html'),
  adminOrderReview: resolve(__dirname, 'admin/order-review/index.html'),
  adminMenu: resolve(__dirname, 'admin/menu/index.html'),
  adminMenuEdit: resolve(__dirname, 'admin/menu/edit/index.html'),
  adminCategories: resolve(__dirname, 'admin/categories/index.html'),
  adminQr: resolve(__dirname, 'admin/qr/index.html'),
  adminSettings: resolve(__dirname, 'admin/settings/index.html'),
};

const routeAliases = new Map([
  ['/menu', '/index.html'],
  ['/menu/', '/index.html'],
]);

function cleanRouteMiddleware() {
  return {
    name: 'clean-route-middleware',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (!req.url) return next();
        const [pathname, search = ''] = req.url.split('?');
        const aliasTarget = routeAliases.get(pathname);
        if (aliasTarget) {
          req.url = search ? `${aliasTarget}?${search}` : aliasTarget;
        }
        next();
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (!req.url) return next();
        const [pathname, search = ''] = req.url.split('?');
        const aliasTarget = routeAliases.get(pathname);
        if (aliasTarget) {
          req.url = search ? `${aliasTarget}?${search}` : aliasTarget;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  appType: 'mpa',
  plugins: [cleanRouteMiddleware()],
  server: {
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY || 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      '/health': {
        target: process.env.VITE_API_PROXY || 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY || 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      '/health': {
        target: process.env.VITE_API_PROXY || 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      input: routes,
    },
  },
});

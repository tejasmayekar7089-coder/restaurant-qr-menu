export const ROUTES = Object.freeze({
  home: '/',
  menuMobile: '/menu/mobile/',
  menuDesktop: '/menu/desktop/',
  dish: '/dish/',
  cart: '/cart/',
  waiterRequest: '/waiter-request/',
  waiterRequestSubmitted: '/waiter-request/submitted/',
  waiterRequestStatus: '/waiter-request/status/',
  orderConfirmation: '/order-confirmation/',
  adminLogin: '/admin/login/',
  adminDashboard: '/admin/',
  adminOrders: '/admin/orders/',
  adminWaiterRequests: '/admin/waiter-requests/',
  adminOrderReview: '/admin/order-review/',
  adminMenu: '/admin/menu/',
  adminMenuEdit: '/admin/menu/edit/',
  adminCategories: '/admin/categories/',
  adminQr: '/admin/qr/',
  adminSettings: '/admin/settings/',
});

const CONTEXT_PARAMS = ['restaurant', 'table'];

export function buildRouteUrl(route, params = {}) {
  const url = new URL(route, window.location.origin);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      url.searchParams.set(key, String(value).trim());
    }
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function initNavigationContext() {
  const currentParams = new URLSearchParams(window.location.search);
  const retained = new URLSearchParams();

  for (const key of CONTEXT_PARAMS) {
    const val = currentParams.get(key);
    if (val) retained.set(key, val);
  }

  if ([...retained.keys()].length === 0) return;

  document.querySelectorAll('a[href]').forEach((anchor) => {
    const rawHref = anchor.getAttribute('href');
    if (!rawHref || rawHref.startsWith('#') || /^https?:\/\//i.test(rawHref)) return;
    if (rawHref.startsWith('/admin')) return;

    const url = new URL(rawHref, window.location.origin);
    for (const [key, val] of retained.entries()) {
      if (!url.searchParams.has(key)) {
        url.searchParams.set(key, val);
      }
    }
    anchor.setAttribute('href', `${url.pathname}${url.search}${url.hash}`);
  });
}

import './styles/main.css';
import {
  initAdminLoginPage,
  initAdminShell,
  requireAdminAuth,
} from './modules/adminAuth.js';
import { initAdminCategoriesPage } from './modules/adminCategories.js';
import { initAdminDashboardPage } from './modules/adminDashboard.js';
import { initAdminMenuEditPage, initAdminMenuPage } from './modules/adminMenu.js';
import { initAdminOrderManagementPage } from './modules/adminOrderManagement.js';
import { initAdminLiveOrdersPage } from './modules/adminOrders.js';
import { initAdminQrPage } from './modules/adminQr.js';
import { initAdminSettingsPage } from './modules/adminSettings.js';
import { initAdminWaiterRequestsPage } from './modules/adminWaiterRequests.js';
import { initCartPage } from './modules/cart.js';
import { initDishDetailsPage, initMenuPage } from './modules/menu.js';
import { initOrderConfirmationPage } from './modules/orders.js';
import {
  initWaiterRequestPage,
  initWaiterRequestStatusPage,
  initWaiterRequestSubmittedPage,
} from './modules/waiterRequests.js';
import { initNavigationContext } from './router.js';

async function bootstrap() {
  const page = document.body?.dataset?.page || '';

  if (page === 'admin-login') {
    initAdminLoginPage();
    return;
  }

  if (page.startsWith('admin-')) {
    const session = await requireAdminAuth();
    if (!session) return;

    initAdminShell(session);

    if (page === 'admin-dashboard') {
      await initAdminDashboardPage(session);
    } else if (page === 'admin-orders') {
      await initAdminLiveOrdersPage(session);
    } else if (page === 'admin-waiter-requests') {
      await initAdminWaiterRequestsPage(session);
    } else if (page === 'admin-order-review') {
      await initAdminOrderManagementPage(session);
    } else if (page === 'admin-menu') {
      await initAdminMenuPage(session);
    } else if (page === 'admin-menu-edit') {
      await initAdminMenuEditPage(session);
    } else if (page === 'admin-categories') {
      await initAdminCategoriesPage(session);
    } else if (page === 'admin-settings') {
      await initAdminSettingsPage(session);
    } else if (page === 'admin-qr') {
      await initAdminQrPage(session);
    }
    return;
  }

  if (page === 'menu-mobile') {
    await initMenuPage('mobile');
  } else if (page === 'menu-desktop') {
    await initMenuPage('desktop');
  } else if (page === 'dish-details') {
    await initDishDetailsPage();
  } else if (page === 'cart') {
    await initCartPage();
  } else if (page === 'order-confirmation') {
    await initOrderConfirmationPage();
  } else if (page === 'waiter-request') {
    initWaiterRequestPage();
  } else if (page === 'waiter-request-submitted') {
    await initWaiterRequestSubmittedPage();
  } else if (page === 'waiter-request-status') {
    await initWaiterRequestStatusPage();
  }

  initNavigationContext();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}

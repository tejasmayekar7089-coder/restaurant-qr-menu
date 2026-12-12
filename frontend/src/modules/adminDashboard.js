import { formatINR } from '../data/menu.js';
import { ROUTES, buildRouteUrl } from '../router.js';
import { apiRequest } from '../services/api.js';
import { applySidebarBadgeCounts, handleAdminApiError } from './adminAuth.js';
import { ORDER_TYPES, mapApiOrderToViewModel } from './orders.js';
import { formatTableLabel } from './storage.js';

function formatTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

function formatStatusLabel(status) {
  const map = {
    RECEIVED: 'Order Received',
    ACCEPTED: 'Accepted',
    PREPARING: 'Preparing',
    READY: 'Ready',
    SERVED: 'Served',
    COMPLETED: 'Completed',
  };
  return map[status] || status;
}

function createRecentOrderRow(order, restaurantId) {
  const row = document.createElement('div');
  row.className = 'py-gutter-md flex items-center justify-between gap-gutter-md';

  const left = document.createElement('div');
  left.className = 'flex items-center gap-gutter-md min-w-0';

  const badge = document.createElement('span');
  badge.className =
    order.orderType === ORDER_TYPES.DIRECT
      ? 'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-light-tertiary-container text-light-on-tertiary-container font-mono text-mono-sm tabular-nums'
      : 'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-light-secondary-container text-light-on-secondary-container font-mono text-mono-sm tabular-nums';
  badge.textContent = `T-${String(order.tableNumber).padStart(2, '0')}`;

  const info = document.createElement('div');
  info.className = 'min-w-0';

  const titleLine = document.createElement('p');
  titleLine.dataset.designTextToken = 'title-md';
  titleLine.className = 'font-title text-title-md text-light-on-surface truncate';
  const typeText =
    order.orderType === ORDER_TYPES.DIRECT ? 'Direct Order' : 'Waiter-Assisted';
  titleLine.textContent = `${order.orderNumber} · ${formatTableLabel(
    order.tableNumber
  )} (${typeText})`;

  const subLine = document.createElement('p');
  subLine.dataset.designTextToken = 'body-sm';
  subLine.className = 'font-body text-body-sm text-light-on-surface-variant truncate';
  const itemSummary = order.items.map((i) => `${i.quantity}× ${i.name}`).join(', ');
  subLine.textContent = `${formatStatusLabel(order.status)} · ${formatINR(
    order.total
  )} · ${formatTime(order.createdAt)} · ${itemSummary}`;

  info.appendChild(titleLine);
  info.appendChild(subLine);
  left.appendChild(badge);
  left.appendChild(info);

  const action = document.createElement('a');
  action.href = buildRouteUrl(ROUTES.adminOrderReview, {
    restaurant: restaurantId,
    orderId: order.id,
  });
  action.dataset.designTextToken = 'label-md';
  action.className =
    'shrink-0 font-label text-label-md rounded-sm border border-light-outline-variant px-gutter-md py-gutter-xs text-light-on-surface hover:bg-light-surface-container-low';
  action.textContent = 'Manage';

  row.appendChild(left);
  row.appendChild(action);
  return row;
}

export async function initAdminDashboardPage(session) {
  const kpiTotalOrders = document.getElementById('kpi-total-orders');
  if (!kpiTotalOrders || !session) return;

  const restaurantId = session.restaurantId;
  const headerSubtitle = document.getElementById('dashboard-subtitle');
  if (headerSubtitle) {
    headerSubtitle.textContent = `Live operations for ${
      session.restaurantName || restaurantId
    } (${restaurantId}) · Connected to PostgreSQL`;
  }

  const kpiOrdersSub = document.getElementById('kpi-total-orders-sub');
  const kpiDirectOrders = document.getElementById('kpi-direct-orders');
  const kpiWaiterOrders = document.getElementById('kpi-waiter-orders');
  const kpiPendingRequests = document.getElementById('kpi-pending-requests');
  const kpiPendingRequestsSub = document.getElementById('kpi-pending-requests-sub');
  const kpiPreparing = document.getElementById('kpi-preparing-orders');
  const kpiPreparingSub = document.getElementById('kpi-preparing-sub');
  const kpiReady = document.getElementById('kpi-ready-orders');
  const kpiReadySub = document.getElementById('kpi-ready-sub');
  const recentList = document.getElementById('dashboard-recent-orders');
  const refreshBtn = document.getElementById('dashboard-refresh-btn');

  async function render() {
    if (recentList) {
      const loadingP = document.createElement('p');
      loadingP.className = 'py-gutter-lg font-body text-body-md text-light-on-surface-variant';
      loadingP.textContent = 'Loading dashboard metrics...';
      recentList.replaceChildren(loadingP);
    }

    let dash;
    try {
      dash = await apiRequest('/api/admin/dashboard', { auth: true });
    } catch (err) {
      if (handleAdminApiError(err)) return;
      if (recentList) {
        const errP = document.createElement('p');
        errP.className =
          'py-gutter-lg font-body text-body-md text-light-error';
        errP.textContent = err?.message || 'Unable to load dashboard metrics.';
        recentList.replaceChildren(errP);
      }
      return;
    }

    kpiTotalOrders.textContent = String(dash.total_orders);
    if (kpiOrdersSub) {
      kpiOrdersSub.textContent = `${dash.direct_orders} Direct · ${dash.waiter_assisted_orders} Waiter-Assisted`;
    }
    if (kpiDirectOrders) kpiDirectOrders.textContent = String(dash.direct_orders);
    if (kpiWaiterOrders) kpiWaiterOrders.textContent = String(dash.waiter_assisted_orders);

    if (kpiPendingRequests) {
      kpiPendingRequests.textContent = String(dash.pending_waiter_requests);
    }
    if (kpiPendingRequestsSub) {
      kpiPendingRequestsSub.textContent = `${dash.pending_cart_reviews} cart review · ${dash.pending_assistance} assistance`;
    }

    if (kpiPreparing) kpiPreparing.textContent = String(dash.preparing_orders);
    if (kpiPreparingSub) kpiPreparingSub.textContent = `${dash.queued_orders} received/accepted`;

    if (kpiReady) kpiReady.textContent = String(dash.ready_orders);
    if (kpiReadySub) {
      kpiReadySub.textContent = `${dash.served_or_completed_orders} served/completed`;
    }

    applySidebarBadgeCounts({
      activeOrdersCount: dash.active_orders_count,
      pendingWaiterCount: dash.pending_waiter_requests,
    });

    if (recentList) {
      recentList.replaceChildren();
      const recent = Array.isArray(dash.recent_orders)
        ? dash.recent_orders.map(mapApiOrderToViewModel).filter(Boolean)
        : [];
      if (recent.length === 0) {
        const empty = document.createElement('p');
        empty.dataset.designTextToken = 'body-md';
        empty.className = 'py-gutter-lg font-body text-body-md text-light-on-surface-variant';
        empty.textContent = `No food orders placed yet for ${
          session.restaurantName || restaurantId
        }.`;
        recentList.appendChild(empty);
      } else {
        for (const order of recent) {
          recentList.appendChild(createRecentOrderRow(order, restaurantId));
        }
      }
    }
  }

  if (refreshBtn) {
    refreshBtn.addEventListener('click', render);
  }

  await render();
}

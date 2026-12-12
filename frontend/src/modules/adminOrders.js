import { formatINR } from '../data/menu.js';
import { ROUTES, buildRouteUrl } from '../router.js';
import { apiRequest } from '../services/api.js';
import { handleAdminApiError, syncAdminSidebarBadges } from './adminAuth.js';
import { ORDER_STATUSES, ORDER_TYPES, mapApiOrderToViewModel } from './orders.js';
import { formatTableLabel } from './storage.js';

const STATUS_LABELS = Object.freeze({
  RECEIVED: 'Order Received',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  READY: 'Ready',
  SERVED: 'Served',
  COMPLETED: 'Completed',
});

function formatTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

function createOrderTypePill(orderType) {
  const isWaiter = orderType === ORDER_TYPES.WAITER_ASSISTED;
  const span = document.createElement('span');
  span.className = isWaiter
    ? 'inline-flex items-center gap-gutter-xs rounded-full bg-light-secondary-container px-gutter-md py-gutter-xs font-label text-label-md text-light-on-secondary-container'
    : 'inline-flex items-center gap-gutter-xs rounded-full bg-light-tertiary-container px-gutter-md py-gutter-xs font-label text-label-md text-light-on-tertiary-container';

  const icon = document.createElement('span');
  icon.className = 'material-symbols-outlined text-label-lg';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = isWaiter ? 'room_service' : 'smartphone';

  const text = document.createElement('span');
  text.textContent = isWaiter ? 'Waiter-Assisted' : 'Direct Order';

  span.appendChild(icon);
  span.appendChild(text);
  return span;
}

function createOrderRow(order, restaurantId, onStatusChange) {
  const tr = document.createElement('tr');
  tr.className = 'order-row';
  tr.dataset.type = order.orderType === ORDER_TYPES.WAITER_ASSISTED ? 'waiter' : 'direct';
  tr.dataset.orderId = order.id;

  const tdOrder = document.createElement('td');
  tdOrder.className = 'px-gutter-lg py-gutter-md align-top';
  const ordNum = document.createElement('p');
  ordNum.dataset.designTextToken = 'mono-md';
  ordNum.className = 'font-mono text-mono-md text-light-on-surface tabular-nums';
  ordNum.textContent = order.orderNumber;
  const tbl = document.createElement('p');
  tbl.dataset.designTextToken = 'title-md';
  tbl.className = 'font-title text-title-md text-light-primary tabular-nums';
  tbl.textContent = formatTableLabel(order.tableNumber);
  tdOrder.appendChild(ordNum);
  tdOrder.appendChild(tbl);

  const tdType = document.createElement('td');
  tdType.className = 'px-gutter-lg py-gutter-md align-top';
  tdType.appendChild(createOrderTypePill(order.orderType));

  const tdItems = document.createElement('td');
  tdItems.className = 'px-gutter-lg py-gutter-md align-top';
  for (const item of order.items) {
    const p = document.createElement('p');
    p.dataset.designTextToken = 'body-md';
    p.className = 'font-body text-body-md text-light-on-surface';
    p.textContent = `${item.quantity}× ${item.name}`;
    tdItems.appendChild(p);
  }
  const totalsP = document.createElement('p');
  totalsP.dataset.designTextToken = 'mono-sm';
  totalsP.className =
    'font-mono text-mono-sm text-light-on-surface-variant tabular-nums pt-gutter-xs';
  totalsP.textContent = `Sub ${formatINR(order.subtotal)} · GST ${formatINR(
    order.gst
  )} · Total ${formatINR(order.total)}`;
  tdItems.appendChild(totalsP);

  const tdTime = document.createElement('td');
  tdTime.className = 'px-gutter-lg py-gutter-md align-top';
  const timeP = document.createElement('p');
  timeP.dataset.designTextToken = 'mono-sm';
  timeP.className = 'font-mono text-mono-sm text-light-on-surface tabular-nums';
  timeP.textContent = formatTime(order.createdAt);
  const waiterP = document.createElement('p');
  waiterP.dataset.designTextToken = 'body-sm';
  waiterP.className = 'font-body text-body-sm text-light-on-surface-variant';
  if (order.orderType === ORDER_TYPES.WAITER_ASSISTED) {
    const parts = [order.assignedWaiter || 'Waiter-Assisted'];
    if (order.waiterRequestNumber) parts.push(order.waiterRequestNumber);
    waiterP.textContent = parts.join(' · ');
  } else {
    waiterP.textContent = 'Self-Service (Direct)';
  }
  tdTime.appendChild(timeP);
  tdTime.appendChild(waiterP);

  const tdStatus = document.createElement('td');
  tdStatus.className = 'px-gutter-lg py-gutter-md align-top';
  const select = document.createElement('select');
  select.setAttribute('aria-label', `Order ${order.orderNumber} status`);
  select.className =
    'rounded-sm border border-light-outline-variant bg-light-surface-container-lowest px-gutter-sm py-gutter-xs font-label text-label-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary';

  const currentIdx = ORDER_STATUSES.indexOf(order.status);
  ORDER_STATUSES.forEach((st, idx) => {
    const opt = document.createElement('option');
    opt.value = st;
    opt.textContent = STATUS_LABELS[st] || st;
    if (st === order.status) {
      opt.selected = true;
    } else if (idx < currentIdx) {
      opt.disabled = true;
    }
    select.appendChild(opt);
  });

  select.addEventListener('change', () => {
    onStatusChange(order.id, select.value, select);
  });
  tdStatus.appendChild(select);

  const tdAction = document.createElement('td');
  tdAction.className = 'px-gutter-lg py-gutter-md align-top text-right';
  const manageLink = document.createElement('a');
  manageLink.href = buildRouteUrl(ROUTES.adminOrderReview, {
    restaurant: restaurantId,
    orderId: order.id,
  });
  manageLink.className =
    'rounded-sm border border-light-outline-variant px-gutter-md py-gutter-xs font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low';
  manageLink.textContent = 'Manage';
  tdAction.appendChild(manageLink);

  tr.appendChild(tdOrder);
  tr.appendChild(tdType);
  tr.appendChild(tdItems);
  tr.appendChild(tdTime);
  tr.appendChild(tdStatus);
  tr.appendChild(tdAction);
  return tr;
}

export async function initAdminLiveOrdersPage(session) {
  const tbody = document.getElementById('live-orders-tbody');
  if (!tbody || !session) return;

  const restaurantId = session.restaurantId;
  const headerWaiterBtn = document.getElementById('orders-view-waiter-btn');
  const feedbackEl = document.getElementById('orders-feedback');
  const refreshBtn = document.getElementById('orders-refresh-btn');
  const filterButtons = document.querySelectorAll('.order-filter');
  const filterAll = document.getElementById('filter-all-orders');
  const filterDirect = document.getElementById('filter-direct-orders');
  const filterWaiter = document.getElementById('filter-waiter-orders');

  let activeFilter = 'all';
  let currentPage = 1;
  const pageSize = 20;

  const ACTIVE_TAB =
    'order-filter rounded-full bg-light-primary px-gutter-lg py-gutter-xs font-label text-label-lg text-light-on-primary';
  const INACTIVE_TAB =
    'order-filter rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-gutter-lg py-gutter-xs font-label text-label-lg text-light-on-surface-variant hover:bg-light-surface-container-low';

  async function render() {
    tbody.replaceChildren();
    const loadTr = document.createElement('tr');
    const loadTd = document.createElement('td');
    loadTd.colSpan = 6;
    loadTd.className = 'px-gutter-lg py-gutter-xl text-center font-body text-body-md text-light-on-surface-variant';
    loadTd.textContent = 'Loading kitchen orders...';
    loadTr.appendChild(loadTd);
    tbody.appendChild(loadTr);

    const typeParam =
      activeFilter === 'direct'
        ? '&order_type=DIRECT'
        : activeFilter === 'waiter'
          ? '&order_type=WAITER_ASSISTED'
          : '';

    let dash;
    let pageData;
    try {
      [dash, pageData] = await Promise.all([
        syncAdminSidebarBadges(),
        apiRequest(`/api/admin/orders?page=${currentPage}&page_size=${pageSize}${typeParam}`, {
          auth: true,
        }),
      ]);
    } catch (err) {
      if (handleAdminApiError(err)) return;
      tbody.replaceChildren();
      const errTr = document.createElement('tr');
      const errTd = document.createElement('td');
      errTd.colSpan = 6;
      errTd.className = 'px-gutter-lg py-gutter-xl text-center font-body text-body-md text-light-error';
      errTd.textContent = err?.message || 'Unable to load orders.';
      errTr.appendChild(errTd);
      tbody.appendChild(errTr);
      return;
    }

    if (dash) {
      if (filterAll) filterAll.textContent = `All Orders (${dash.total_orders})`;
      if (filterDirect) filterDirect.textContent = `Direct Orders (${dash.direct_orders})`;
      if (filterWaiter) filterWaiter.textContent = `Waiter-Assisted (${dash.waiter_assisted_orders})`;
      if (headerWaiterBtn) {
        headerWaiterBtn.textContent = `View Waiter Requests (${dash.pending_waiter_requests})`;
      }
    }

    const visibleOrders = Array.isArray(pageData.items)
      ? pageData.items.map(mapApiOrderToViewModel).filter(Boolean)
      : [];

    tbody.replaceChildren();

    if (visibleOrders.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.className = 'px-gutter-lg py-gutter-2xl text-center';
      const p = document.createElement('p');
      p.dataset.designTextToken = 'body-md';
      p.className = 'font-body text-body-md text-light-on-surface-variant';
      p.textContent =
        (dash?.total_orders || 0) === 0
          ? `No confirmed kitchen orders yet for ${session.restaurantName || restaurantId}.`
          : 'No orders match the selected order type filter.';
      td.appendChild(p);
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const order of visibleOrders) {
      tbody.appendChild(
        createOrderRow(order, restaurantId, async (orderId, nextStatus, selectEl) => {
          selectEl.disabled = true;
          try {
            const updatedRaw = await apiRequest(`/api/admin/orders/${orderId}`, {
              method: 'PATCH',
              auth: true,
              body: { status: nextStatus },
            });
            const updated = mapApiOrderToViewModel(updatedRaw);
            if (feedbackEl && updated) {
              feedbackEl.hidden = false;
              feedbackEl.textContent = `Updated ${updated.orderNumber} to ${
                STATUS_LABELS[updated.status] || updated.status
              }.`;
            }
          } catch (err) {
            if (handleAdminApiError(err)) return;
            if (feedbackEl) {
              feedbackEl.hidden = false;
              feedbackEl.textContent = err?.message || 'Unable to update order status.';
            }
          } finally {
            await render();
          }
        })
      );
    }

    if (pageData.total_pages > 1) {
      const pagerTr = document.createElement('tr');
      const pagerTd = document.createElement('td');
      pagerTd.colSpan = 6;
      pagerTd.className =
        'px-gutter-lg py-gutter-md bg-light-surface-container-low text-right font-label text-label-md text-light-on-surface-variant';

      const wrap = document.createElement('div');
      wrap.className = 'flex items-center justify-between';
      const summary = document.createElement('span');
      summary.textContent = `Page ${pageData.page} of ${pageData.total_pages} (${pageData.total} total)`;

      const btns = document.createElement('div');
      btns.className = 'flex items-center gap-gutter-sm';
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.disabled = currentPage <= 1;
      prevBtn.className =
        'rounded-sm border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-xs disabled:opacity-50';
      prevBtn.textContent = 'Previous';
      prevBtn.addEventListener('click', () => {
        if (currentPage > 1) {
          currentPage -= 1;
          render();
        }
      });

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.disabled = currentPage >= pageData.total_pages;
      nextBtn.className =
        'rounded-sm border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-xs disabled:opacity-50';
      nextBtn.textContent = 'Next';
      nextBtn.addEventListener('click', () => {
        if (currentPage < pageData.total_pages) {
          currentPage += 1;
          render();
        }
      });

      btns.appendChild(prevBtn);
      btns.appendChild(nextBtn);
      wrap.appendChild(summary);
      wrap.appendChild(btns);
      pagerTd.appendChild(wrap);
      pagerTr.appendChild(pagerTd);
      tbody.appendChild(pagerTr);
    }
  }

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFilter = btn.dataset.type || 'all';
      currentPage = 1;
      filterButtons.forEach((f) => {
        f.className = f === btn ? ACTIVE_TAB : INACTIVE_TAB;
      });
      render();
    });
  });

  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      if (feedbackEl) feedbackEl.hidden = true;
      render();
    });
  }

  await render();
}

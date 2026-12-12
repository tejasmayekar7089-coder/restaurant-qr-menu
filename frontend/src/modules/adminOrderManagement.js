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

export async function initAdminOrderManagementPage(session) {
  const listWrap = document.getElementById('om-orders-list');
  if (!listWrap || !session) return;

  const restaurantId = session.restaurantId;
  const params = new URLSearchParams(window.location.search);
  let selectedOrderId = params.get('orderId') || '';

  const backLink = document.getElementById('om-back-link');
  const cancelLink = document.getElementById('om-cancel-link');
  const headerSubtitle = document.getElementById('om-header-subtitle');
  const headerBadge = document.getElementById('om-header-badge');
  const searchInput = document.getElementById('om-search');
  const statusFilter = document.getElementById('om-status-filter');
  const typeFilter = document.getElementById('om-type-filter');
  const emptyState = document.getElementById('om-empty-state');
  const detailGrid = document.getElementById('om-detail-grid');

  const itemsListEl = document.getElementById('om-items-list');
  const notesEl = document.getElementById('om-notes');
  const historyEl = document.getElementById('om-status-history');
  const waiterSection = document.getElementById('om-linked-waiter-section');
  const waiterInfoEl = document.getElementById('om-linked-waiter-info');

  const metaOrderNum = document.getElementById('om-meta-order-number');
  const metaTable = document.getElementById('om-meta-table');
  const metaType = document.getElementById('om-meta-type');
  const metaCreated = document.getElementById('om-meta-created');

  const statusSelect = document.getElementById('om-status-select');
  const updateStatusBtn = document.getElementById('om-update-status-btn');
  const feedbackEl = document.getElementById('om-feedback');

  const subtotalEl = document.getElementById('om-subtotal');
  const gstEl = document.getElementById('om-gst');
  const totalEl = document.getElementById('om-total');

  if (backLink) {
    backLink.href = buildRouteUrl(ROUTES.adminOrders, { restaurant: restaurantId });
  }
  if (cancelLink) {
    cancelLink.href = buildRouteUrl(ROUTES.adminOrders, { restaurant: restaurantId });
  }
  if (headerSubtitle) {
    headerSubtitle.textContent = `Search, inspect, and advance kitchen status for ${
      session.restaurantName || restaurantId
    }`;
  }

  let currentOrders = [];

  function renderDetail(order) {
    if (!order) {
      if (detailGrid) detailGrid.hidden = true;
      if (emptyState) emptyState.hidden = false;
      if (headerBadge) headerBadge.textContent = 'No order selected';
      if (updateStatusBtn) updateStatusBtn.disabled = true;
      return;
    }

    if (detailGrid) detailGrid.hidden = false;
    if (emptyState) emptyState.hidden = true;
    if (updateStatusBtn) updateStatusBtn.disabled = false;

    const tableLabel = formatTableLabel(order.tableNumber);
    const typeLabel =
      order.orderType === ORDER_TYPES.WAITER_ASSISTED
        ? 'Waiter-Assisted'
        : 'Direct Order';

    if (headerBadge) {
      headerBadge.textContent = `${order.orderNumber} · ${tableLabel}`;
    }

    if (itemsListEl) {
      itemsListEl.replaceChildren();
      for (const item of order.items) {
        const row = document.createElement('div');
        row.className = 'py-gutter-md flex items-center justify-between gap-gutter-lg';

        const left = document.createElement('div');
        const nameP = document.createElement('p');
        nameP.dataset.designTextToken = 'title-md';
        nameP.className = 'font-title text-title-md text-light-on-surface';
        nameP.textContent = `${item.quantity}× ${item.name}`;

        const unitP = document.createElement('p');
        unitP.dataset.designTextToken = 'mono-sm';
        unitP.className = 'font-mono text-mono-sm text-light-on-surface-variant tabular-nums';
        unitP.textContent = `${formatINR(item.unitPrice)} each`;

        left.appendChild(nameP);
        left.appendChild(unitP);

        const priceSpan = document.createElement('span');
        priceSpan.dataset.designTextToken = 'mono-md';
        priceSpan.className =
          'font-mono text-mono-md text-light-on-surface tabular-nums text-right';
        priceSpan.textContent = formatINR(item.lineTotal);

        row.appendChild(left);
        row.appendChild(priceSpan);
        itemsListEl.appendChild(row);
      }
    }

    if (notesEl) {
      notesEl.textContent = order.notes || 'No kitchen notes provided.';
    }

    if (historyEl) {
      historyEl.textContent = `Current: ${
        STATUS_LABELS[order.status] || order.status
      } (updated ${formatTime(order.updatedAt)})`;
    }

    if (waiterSection && waiterInfoEl) {
      if (order.orderType === ORDER_TYPES.WAITER_ASSISTED) {
        waiterSection.hidden = false;
        const linkedReq = order.linkedWaiterRequest;
        const reqNum = linkedReq?.requestNumber || order.waiterRequestNumber || 'N/A';
        const waiterName =
          linkedReq?.assignedWaiter || order.assignedWaiter || 'Unassigned';
        const reqStatus = linkedReq ? ` · Request Status: ${linkedReq.status}` : '';
        waiterInfoEl.textContent = `Linked Request: ${reqNum} · Assigned Waiter: ${waiterName}${reqStatus}`;
      } else {
        waiterSection.hidden = true;
      }
    }

    if (metaOrderNum) metaOrderNum.textContent = order.orderNumber;
    if (metaTable) metaTable.textContent = tableLabel;
    if (metaType) metaType.textContent = typeLabel;
    if (metaCreated) metaCreated.textContent = formatTime(order.createdAt);

    if (statusSelect) {
      statusSelect.replaceChildren();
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
        statusSelect.appendChild(opt);
      });
    }

    if (subtotalEl) subtotalEl.textContent = formatINR(order.subtotal);
    if (gstEl) gstEl.textContent = formatINR(order.gst);
    if (totalEl) totalEl.textContent = formatINR(order.total);
  }

  function renderFilteredList() {
    listWrap.replaceChildren();

    if (currentOrders.length === 0) {
      const p = document.createElement('p');
      p.dataset.designTextToken = 'body-sm';
      p.className = 'font-body text-body-sm text-light-on-surface-variant';
      p.textContent = 'No orders match the current search or filters.';
      listWrap.appendChild(p);
      renderDetail(null);
      return;
    }

    let selected = currentOrders.find((o) => o.id === selectedOrderId);
    if (!selected) {
      selected = currentOrders[0];
      selectedOrderId = selected.id;
    }

    for (const order of currentOrders) {
      const isSelected = order.id === selectedOrderId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.orderId = order.id;
      btn.className = isSelected
        ? 'rounded-sm border-2 border-light-primary bg-light-surface-container-low px-gutter-md py-gutter-xs font-mono text-mono-sm text-light-primary tabular-nums'
        : 'rounded-sm border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-xs font-mono text-mono-sm text-light-on-surface hover:bg-light-surface-container-low tabular-nums';
      btn.textContent = `${order.orderNumber} · ${formatTableLabel(
        order.tableNumber
      )} · ${STATUS_LABELS[order.status] || order.status}`;
      btn.addEventListener('click', () => {
        selectedOrderId = order.id;
        if (feedbackEl) feedbackEl.hidden = true;
        renderFilteredList();
      });
      listWrap.appendChild(btn);
    }

    renderDetail(selected);
  }

  async function fetchAndRender() {
    const query = (searchInput?.value || '').trim();
    const statusVal = statusFilter?.value || 'ALL';
    const typeVal = typeFilter?.value || 'ALL';

    const qs = new URLSearchParams({ page: '1', page_size: '50' });
    if (statusVal !== 'ALL') qs.set('status', statusVal);
    if (typeVal !== 'ALL') qs.set('order_type', typeVal);
    if (query) qs.set('q', query);

    try {
      const [, pageData] = await Promise.all([
        syncAdminSidebarBadges(),
        apiRequest(`/api/admin/orders?${qs.toString()}`, { auth: true }),
      ]);
      currentOrders = Array.isArray(pageData.items)
        ? pageData.items.map(mapApiOrderToViewModel).filter(Boolean)
        : [];
      renderFilteredList();
    } catch (err) {
      if (handleAdminApiError(err)) return;
      listWrap.replaceChildren();
      const errP = document.createElement('p');
      errP.className = 'font-body text-body-sm text-light-error';
      errP.textContent = err?.message || 'Unable to load orders.';
      listWrap.appendChild(errP);
      renderDetail(null);
    }
  }

  if (searchInput) searchInput.addEventListener('input', fetchAndRender);
  if (statusFilter) statusFilter.addEventListener('change', fetchAndRender);
  if (typeFilter) typeFilter.addEventListener('change', fetchAndRender);

  if (updateStatusBtn && statusSelect) {
    updateStatusBtn.addEventListener('click', async () => {
      if (!selectedOrderId) return;
      updateStatusBtn.disabled = true;
      try {
        const updatedRaw = await apiRequest(`/api/admin/orders/${selectedOrderId}`, {
          method: 'PATCH',
          auth: true,
          body: { status: statusSelect.value },
        });
        const updated = mapApiOrderToViewModel(updatedRaw);
        if (feedbackEl && updated) {
          feedbackEl.hidden = false;
          feedbackEl.className =
            'rounded-sm border border-light-outline-variant bg-light-surface-container-low px-gutter-md py-gutter-xs font-body text-body-sm text-light-on-surface';
          feedbackEl.textContent = `Order ${updated.orderNumber} updated to ${
            STATUS_LABELS[updated.status] || updated.status
          }.`;
        }
      } catch (err) {
        if (handleAdminApiError(err)) return;
        if (feedbackEl) {
          feedbackEl.hidden = false;
          feedbackEl.className =
            'rounded-sm border border-light-error bg-light-error-container px-gutter-md py-gutter-xs font-body text-body-sm text-light-on-error-container';
          feedbackEl.textContent = err?.message || 'Unable to update order status.';
        }
      } finally {
        updateStatusBtn.disabled = false;
        await fetchAndRender();
      }
    });
  }

  await fetchAndRender();
}

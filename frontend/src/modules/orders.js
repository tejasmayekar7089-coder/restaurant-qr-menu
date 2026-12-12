import { formatINR } from '../data/menu.js';
import { ROUTES, buildRouteUrl } from '../router.js';
import { ApiError, apiRequest } from '../services/api.js';
import {
  ORDERING_MODES,
  clearCart,
  clearSubmissionAttempt,
  formatTableLabel,
  getOrCreateSubmissionAttempt,
  getOrderTrackingToken,
  getTableContext,
  saveCartNotes,
  saveOrderTrackingToken,
} from './storage.js';

export const ORDER_TYPES = Object.freeze({
  DIRECT: 'DIRECT',
  WAITER_ASSISTED: 'WAITER_ASSISTED',
});

export const ORDER_STATUSES = Object.freeze([
  'RECEIVED',
  'ACCEPTED',
  'PREPARING',
  'READY',
  'SERVED',
  'COMPLETED',
]);

const STATUS_META = Object.freeze({
  RECEIVED: { label: 'Order Received', icon: 'receipt_long' },
  ACCEPTED: { label: 'Accepted', icon: 'check_circle' },
  PREPARING: { label: 'Preparing', icon: 'skillet' },
  READY: { label: 'Ready', icon: 'notifications_active' },
  SERVED: { label: 'Served', icon: 'room_service' },
  COMPLETED: { label: 'Completed', icon: 'task_alt' },
});

export function mapApiOrderToViewModel(apiOrder) {
  if (!apiOrder || typeof apiOrder !== 'object') return null;
  return {
    id: String(apiOrder.id),
    restaurantId: String(apiOrder.restaurant_slug || apiOrder.restaurant_id),
    restaurantUuid: String(apiOrder.restaurant_id),
    restaurantName: String(apiOrder.restaurant_name || ''),
    tableId: String(apiOrder.table_id || ''),
    tableNumber: String(apiOrder.table_number || ''),
    orderNumber: String(apiOrder.order_number || ''),
    orderType: apiOrder.order_type || ORDER_TYPES.DIRECT,
    status: apiOrder.status || 'RECEIVED',
    subtotal: Number(apiOrder.subtotal ?? 0),
    gstRate: Number(apiOrder.gst_rate ?? 0.05),
    gst: Number(apiOrder.gst_amount ?? 0),
    total: Number(apiOrder.total_amount ?? 0),
    notes: String(apiOrder.notes || ''),
    waiterRequestId: apiOrder.waiter_request_id || null,
    waiterRequestNumber: apiOrder.linked_waiter_request?.request_number || null,
    linkedWaiterRequest: apiOrder.linked_waiter_request
      ? {
          id: apiOrder.linked_waiter_request.id,
          requestNumber: apiOrder.linked_waiter_request.request_number,
          requestType: apiOrder.linked_waiter_request.request_type,
          status: apiOrder.linked_waiter_request.status,
          assignedWaiter: apiOrder.linked_waiter_request.assigned_waiter_name || null,
        }
      : null,
    assignedWaiter: apiOrder.assigned_waiter_name || null,
    items: Array.isArray(apiOrder.items)
      ? apiOrder.items.map((item) => ({
          id: item.id,
          dishId: item.dish_slug || item.menu_item_id,
          menuItemId: item.menu_item_id,
          name: item.dish_name_snapshot,
          dietary: item.dietary_snapshot,
          quantity: item.quantity,
          unitPrice: Number(item.unit_price_snapshot ?? 0),
          lineTotal: Number(item.line_total ?? 0),
        }))
      : [],
    createdAt: apiOrder.created_at,
    updatedAt: apiOrder.updated_at,
  };
}

export async function submitDirectOrder({
  restaurant,
  table,
  mode,
  items,
  notes = '',
  idempotencyKey = '',
  recoverySecret = '',
  clearCartOnSuccess = true,
} = {}) {
  if (mode !== ORDERING_MODES.DIRECT) {
    return {
      ok: false,
      code: 'WRONG_MODE',
      reason:
        'Direct submission is only allowed in Order Without Waiter mode. Switch to Direct mode to place this order.',
    };
  }

  if (!Array.isArray(items) || items.length === 0) {
    return {
      ok: false,
      code: 'EMPTY_CART',
      reason: 'Your cart is empty. Add at least one dish before placing an order.',
    };
  }

  const context = { restaurant, table };
  const attempt =
    idempotencyKey && recoverySecret
      ? { idempotencyKey, recoverySecret }
      : getOrCreateSubmissionAttempt('direct_order', context);

  try {
    const data = await apiRequest('/api/orders', {
      method: 'POST',
      headers: {
        'Idempotency-Key': attempt.idempotencyKey,
        'X-Recovery-Secret': attempt.recoverySecret,
      },
      body: {
        restaurant_id: restaurant,
        table_number: table,
        order_type: ORDER_TYPES.DIRECT,
        items: items.map((entry) => ({
          dish_id: entry.dishId,
          quantity: entry.quantity,
        })),
        notes: String(notes || '').trim(),
        idempotency_key: attempt.idempotencyKey,
        recovery_secret: attempt.recoverySecret,
      },
    });

    const order = mapApiOrderToViewModel(data.order);
    const trackingToken = data.tracking_token || '';
    if (trackingToken && order) {
      saveOrderTrackingToken(order.id, trackingToken);
    }

    if (clearCartOnSuccess) {
      clearCart(context);
      saveCartNotes('', context);
    }
    clearSubmissionAttempt('direct_order', context);

    return {
      ok: true,
      order,
      trackingToken,
      duplicate: Boolean(data.duplicate),
      recovered: Boolean(data.recovered),
    };
  } catch (err) {
    if (err instanceof ApiError && err.status === 409 && err.code === 'IDEMPOTENCY_CONFLICT') {
      clearSubmissionAttempt('direct_order', context);
    }
    return {
      ok: false,
      code: err?.code || 'ORDER_FAILED',
      reason: err?.message || 'Unable to place your order right now.',
    };
  }
}

export async function fetchOrderByTrackingToken(trackingToken) {
  const clean = typeof trackingToken === 'string' ? trackingToken.trim() : '';
  if (!clean) {
    return { ok: false, code: 'MISSING_TOKEN', reason: 'Missing order tracking token.' };
  }
  try {
    const data = await apiRequest(`/api/orders/${encodeURIComponent(clean)}`);
    return { ok: true, order: mapApiOrderToViewModel(data) };
  } catch (err) {
    return {
      ok: false,
      code: err?.code || 'ORDER_NOT_FOUND',
      reason: err?.message || 'We could not locate this order.',
    };
  }
}

function formatShortTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function createStatusStepRow(statusKey, index, currentIdx, updatedAt) {
  const meta = STATUS_META[statusKey];
  const isCompletedAll = currentIdx === ORDER_STATUSES.length - 1;
  const isDone = index < currentIdx || (isCompletedAll && index === currentIdx);
  const isCurrent = index === currentIdx && !isCompletedAll;

  const li = document.createElement('li');
  li.className = `flex items-center justify-between${
    !isDone && !isCurrent ? ' opacity-60' : ''
  }`;
  li.dataset.status = statusKey;
  li.dataset.state = isDone ? 'done' : isCurrent ? 'current' : 'pending';

  const left = document.createElement('div');
  left.className = 'flex items-center gap-gutter-md';

  const badge = document.createElement('span');
  if (isDone) {
    badge.className =
      'inline-flex h-6 w-6 items-center justify-center rounded-full bg-light-tertiary-container text-light-on-tertiary-container';
    const icon = document.createElement('span');
    icon.className = 'material-symbols-outlined text-label-lg';
    icon.textContent = 'check';
    badge.appendChild(icon);
  } else if (isCurrent) {
    badge.className =
      'inline-flex h-6 w-6 items-center justify-center rounded-full bg-light-primary text-light-on-primary';
    const icon = document.createElement('span');
    icon.className = 'material-symbols-outlined text-label-lg';
    icon.textContent = meta.icon;
    badge.appendChild(icon);
  } else {
    badge.className =
      'inline-flex h-6 w-6 items-center justify-center rounded-full border border-light-outline-variant bg-light-surface-container-low';
    const dot = document.createElement('span');
    dot.className = 'h-2 w-2 rounded-full bg-light-outline';
    badge.appendChild(dot);
  }

  const label = document.createElement('span');
  label.dataset.designTextToken = 'title-md';
  label.className = isDone
    ? 'font-title text-title-md text-light-on-surface'
    : isCurrent
      ? 'font-title text-title-md text-light-primary'
      : 'font-title text-title-md text-light-on-surface-variant';
  label.textContent = meta.label;

  left.appendChild(badge);
  left.appendChild(label);
  li.appendChild(left);

  if (isCurrent) {
    const right = document.createElement('span');
    right.dataset.designTextToken = 'label-md';
    right.className = 'font-label text-label-md text-light-primary';
    right.textContent = updatedAt ? `Now · ${formatShortTime(updatedAt)}` : 'In progress';
    li.appendChild(right);
  }

  return li;
}

export async function initOrderConfirmationPage() {
  const statusListEl = document.getElementById('order-status-list');
  if (!statusListEl) return;

  const context = getTableContext();
  const params = new URLSearchParams(window.location.search);
  const queryToken = params.get('token') || '';
  const queryOrderId = params.get('orderId') || '';
  const token = queryToken || getOrderTrackingToken(queryOrderId);

  const headerNumber = document.getElementById('order-header-number');
  const tableBadge = document.getElementById('order-table-badge');
  const notFoundSection = document.getElementById('order-not-found');
  const contentSection = document.getElementById('order-content');
  const backLink = document.getElementById('order-back-link');

  if (tableBadge) tableBadge.textContent = formatTableLabel(context.table);
  if (backLink) backLink.href = buildRouteUrl(ROUTES.menuMobile, context);
  if (headerNumber) headerNumber.textContent = 'Loading order...';

  function renderOrder(order) {
    saveOrderTrackingToken(order.id, token);

    if (notFoundSection) notFoundSection.hidden = true;
    if (contentSection) contentSection.hidden = false;

    const tableLabel = formatTableLabel(order.tableNumber);
    const orderContext = { restaurant: order.restaurantId, table: order.tableNumber };

    document.title = `Order ${order.orderNumber} — ${order.restaurantName || 'Kesar Courtyard'}`;
    if (headerNumber) headerNumber.textContent = `Order ${order.orderNumber}`;
    if (tableBadge) tableBadge.textContent = tableLabel;
    if (backLink) backLink.href = buildRouteUrl(ROUTES.menuMobile, orderContext);

    const typeLabel = document.getElementById('order-type-label');
    const createdTime = document.getElementById('order-created-time');
    const headline = document.getElementById('order-headline');
    const subtitle = document.getElementById('order-subtitle');
    const itemsHeading = document.getElementById('order-items-heading');
    const itemsList = document.getElementById('order-items-list');
    const subtotalEl = document.getElementById('order-subtotal');
    const gstEl = document.getElementById('order-gst');
    const totalEl = document.getElementById('order-total');
    const notesRow = document.getElementById('order-notes-row');
    const notesText = document.getElementById('order-notes-text');

    if (typeLabel) {
      typeLabel.textContent =
        order.orderType === ORDER_TYPES.DIRECT ? 'Direct Order' : 'Waiter-Assisted Order';
    }
    if (createdTime) {
      createdTime.textContent = formatShortTime(order.createdAt);
    }

    const currentIdx = Math.max(0, ORDER_STATUSES.indexOf(order.status));
    const statusHeadlineMap = {
      RECEIVED: 'Order sent to the kitchen',
      ACCEPTED: 'Your order is accepted',
      PREPARING: 'Your order is in the kitchen',
      READY: 'Your order is ready to serve',
      SERVED: 'Enjoy your meal',
      COMPLETED: 'Order completed',
    };

    if (headline) {
      headline.textContent =
        statusHeadlineMap[order.status] || 'Your order is in the kitchen';
    }
    if (subtitle) {
      if (order.orderType === ORDER_TYPES.DIRECT) {
        subtitle.textContent = `Placed directly for ${tableLabel} (${
          order.restaurantName || order.restaurantId
        }). Kitchen updates appear below.`;
      } else {
        const waiterPart = order.assignedWaiter
          ? `Confirmed with ${order.assignedWaiter} at ${tableLabel}`
          : `Confirmed for ${tableLabel}`;
        const reqPart = order.waiterRequestNumber
          ? ` (from Request ${order.waiterRequestNumber})`
          : '';
        subtitle.textContent = `${waiterPart}${reqPart}. Kitchen updates appear below.`;
      }
    }

    statusListEl.replaceChildren();
    ORDER_STATUSES.forEach((statusKey, idx) => {
      statusListEl.appendChild(
        createStatusStepRow(statusKey, idx, currentIdx, order.updatedAt)
      );
    });

    if (itemsHeading) {
      itemsHeading.textContent = `Confirmed Items · ${tableLabel}`;
    }

    if (itemsList) {
      itemsList.replaceChildren();
      for (const item of order.items) {
        const row = document.createElement('div');
        row.className = 'py-gutter-sm flex items-center justify-between gap-gutter-md';

        const nameSpan = document.createElement('span');
        nameSpan.dataset.designTextToken = 'body-md';
        nameSpan.className = 'font-body text-body-md text-light-on-surface';
        nameSpan.textContent = `${item.quantity}× ${item.name}`;

        const priceSpan = document.createElement('span');
        priceSpan.dataset.designTextToken = 'mono-sm';
        priceSpan.className =
          'font-mono text-mono-sm text-light-on-surface tabular-nums shrink-0';
        priceSpan.textContent = formatINR(item.lineTotal);

        row.appendChild(nameSpan);
        row.appendChild(priceSpan);
        itemsList.appendChild(row);
      }
    }

    if (subtotalEl) subtotalEl.textContent = formatINR(order.subtotal);
    if (gstEl) gstEl.textContent = formatINR(order.gst);
    if (totalEl) totalEl.textContent = formatINR(order.total);

    if (notesRow && notesText) {
      if (order.notes) {
        notesRow.hidden = false;
        notesText.textContent = order.notes;
      } else {
        notesRow.hidden = true;
        notesText.textContent = '';
      }
    }
  }

  const result = token
    ? await fetchOrderByTrackingToken(token)
    : { ok: false, reason: 'No tracking token found for this order.' };

  if (!result.ok || !result.order) {
    document.title = 'Order Not Found — Kesar Courtyard';
    if (headerNumber) headerNumber.textContent = 'Order Not Found';
    if (notFoundSection) notFoundSection.hidden = false;
    if (contentSection) contentSection.hidden = true;
    return;
  }

  let currentOrder = result.order;
  renderOrder(currentOrder);

  if (currentOrder.status === 'COMPLETED') return;

  let pollInFlight = false;
  let pollTimer = null;

  const stopPolling = () => {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('pagehide', stopPolling);
  };

  const pollStatus = async () => {
    if (pollInFlight || document.hidden) return;
    pollInFlight = true;
    try {
      const nextRes = await fetchOrderByTrackingToken(token);
      if (nextRes.ok && nextRes.order) {
        if (
          nextRes.order.status !== currentOrder.status ||
          nextRes.order.updatedAt !== currentOrder.updatedAt
        ) {
          currentOrder = nextRes.order;
          renderOrder(currentOrder);
        }
        if (currentOrder.status === 'COMPLETED') {
          stopPolling();
        }
      }
    } finally {
      pollInFlight = false;
    }
  };

  const handleVisibility = () => {
    if (!document.hidden) {
      void pollStatus();
    }
  };

  pollTimer = window.setInterval(pollStatus, 4000);
  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('pagehide', stopPolling);
}

import { formatINR } from '../data/menu.js';
import { ROUTES, buildRouteUrl } from '../router.js';
import { ApiError, apiRequest } from '../services/api.js';
import { mapApiOrderToViewModel } from './orders.js';
import {
  clearCart,
  clearSubmissionAttempt,
  formatTableLabel,
  getOrCreateSubmissionAttempt,
  getTableContext,
  getWaiterTrackingToken,
  saveCartNotes,
  saveOrderTrackingToken,
  saveWaiterTrackingToken,
} from './storage.js';

export const WAITER_REQUEST_TYPES = Object.freeze({
  ASSISTANCE_ONLY: 'ASSISTANCE_ONLY',
  CART_REVIEW: 'CART_REVIEW',
});

export const WAITER_REQUEST_STATUSES = Object.freeze([
  'SENT',
  'ACCEPTED',
  'ASSIGNED',
  'ON_THE_WAY',
  'COMPLETED',
]);

const STATUS_META = Object.freeze({
  SENT: { label: 'Request Sent', icon: 'notifications_active', badge: 'Request Sent' },
  ACCEPTED: { label: 'Request Accepted', icon: 'check_circle', badge: 'Accepted' },
  ASSIGNED: { label: 'Waiter Assigned', icon: 'person_check', badge: 'Waiter Assigned' },
  ON_THE_WAY: {
    label: 'Waiter On The Way',
    icon: 'directions_walk',
    badge: 'Waiter On The Way',
  },
  COMPLETED: { label: 'Assistance Completed', icon: 'task_alt', badge: 'Completed' },
});

export function mapApiWaiterRequestToViewModel(apiReq) {
  if (!apiReq || typeof apiReq !== 'object') return null;
  return {
    id: String(apiReq.id),
    restaurantId: String(apiReq.restaurant_slug || apiReq.restaurant_id),
    restaurantUuid: String(apiReq.restaurant_id),
    restaurantName: String(apiReq.restaurant_name || ''),
    tableId: String(apiReq.table_id || ''),
    tableNumber: String(apiReq.table_number || ''),
    requestNumber: String(apiReq.request_number || ''),
    requestType: apiReq.request_type || WAITER_REQUEST_TYPES.ASSISTANCE_ONLY,
    status: apiReq.status || 'SENT',
    note: String(apiReq.note || ''),
    assignedWaiter: apiReq.assigned_waiter_name || null,
    gstRate: Number(apiReq.gst_rate ?? 0.05),
    subtotal: Number(apiReq.estimated_subtotal ?? 0),
    gst: Number(apiReq.estimated_gst ?? 0),
    total: Number(apiReq.estimated_total ?? 0),
    linkedOrderId: apiReq.linked_order_id || null,
    linkedOrderNumber: apiReq.linked_order_number || null,
    linkedOrderStatus: apiReq.linked_order_status || null,
    items: Array.isArray(apiReq.items)
      ? apiReq.items.map((item) => ({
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
    createdAt: apiReq.created_at,
    updatedAt: apiReq.updated_at,
  };
}

export async function submitWaiterRequest({
  restaurant,
  table,
  requestType,
  items = [],
  note = '',
  idempotencyKey = '',
  recoverySecret = '',
  clearCartOnSuccess = true,
} = {}) {
  const cleanType =
    requestType === WAITER_REQUEST_TYPES.CART_REVIEW
      ? WAITER_REQUEST_TYPES.CART_REVIEW
      : WAITER_REQUEST_TYPES.ASSISTANCE_ONLY;

  if (cleanType === WAITER_REQUEST_TYPES.CART_REVIEW && (!Array.isArray(items) || items.length === 0)) {
    return {
      ok: false,
      code: 'EMPTY_CART',
      reason: 'Your cart is empty. Add at least one dish to send a prepared cart to a waiter.',
    };
  }

  const context = { restaurant, table };
  const attemptKind = cleanType === WAITER_REQUEST_TYPES.CART_REVIEW ? 'wr_cart' : 'wr_assist';
  const attempt =
    idempotencyKey && recoverySecret
      ? { idempotencyKey, recoverySecret }
      : getOrCreateSubmissionAttempt(attemptKind, context);

  try {
    const data = await apiRequest('/api/waiter-requests', {
      method: 'POST',
      headers: {
        'Idempotency-Key': attempt.idempotencyKey,
        'X-Recovery-Secret': attempt.recoverySecret,
      },
      body: {
        restaurant_id: restaurant,
        table_number: table,
        request_type: cleanType,
        items:
          cleanType === WAITER_REQUEST_TYPES.CART_REVIEW
            ? items.map((entry) => ({ dish_id: entry.dishId, quantity: entry.quantity }))
            : [],
        note: String(note || '').trim(),
        idempotency_key: attempt.idempotencyKey,
        recovery_secret: attempt.recoverySecret,
      },
    });

    const request = mapApiWaiterRequestToViewModel(data.waiter_request);
    const trackingToken = data.tracking_token || '';
    if (trackingToken && request) {
      saveWaiterTrackingToken(request.id, trackingToken, context);
    }

    if (cleanType === WAITER_REQUEST_TYPES.CART_REVIEW && clearCartOnSuccess) {
      clearCart(context);
      saveCartNotes('', context);
    }
    clearSubmissionAttempt(attemptKind, context);

    return {
      ok: true,
      request,
      trackingToken,
      duplicate: Boolean(data.duplicate),
      recovered: Boolean(data.recovered),
    };
  } catch (err) {
    if (err instanceof ApiError && err.status === 409 && err.code === 'IDEMPOTENCY_CONFLICT') {
      clearSubmissionAttempt(attemptKind, context);
    }
    return {
      ok: false,
      code: err?.code || 'WAITER_REQUEST_FAILED',
      reason: err?.message || 'Unable to submit waiter request right now.',
    };
  }
}

export async function fetchWaiterRequestByToken(trackingToken) {
  const clean = typeof trackingToken === 'string' ? trackingToken.trim() : '';
  if (!clean) {
    return { ok: false, code: 'MISSING_TOKEN', reason: 'Missing waiter tracking token.' };
  }
  try {
    const data = await apiRequest(`/api/waiter-requests/${encodeURIComponent(clean)}`);
    return { ok: true, request: mapApiWaiterRequestToViewModel(data) };
  } catch (err) {
    return {
      ok: false,
      code: err?.code || 'WAITER_REQUEST_NOT_FOUND',
      reason: err?.message || 'Waiter request not found.',
    };
  }
}

export async function confirmWaiterReviewedOrder(trackingToken) {
  const clean = typeof trackingToken === 'string' ? trackingToken.trim() : '';
  if (!clean) {
    return { ok: false, code: 'MISSING_TOKEN', reason: 'Missing waiter tracking token.' };
  }
  try {
    const data = await apiRequest(
      `/api/waiter-requests/${encodeURIComponent(clean)}/confirm-order`,
      { method: 'POST' }
    );
    const order = mapApiOrderToViewModel(data.order);
    const request = mapApiWaiterRequestToViewModel(data.waiter_request);
    const orderToken = data.tracking_token || '';
    if (orderToken && order) {
      saveOrderTrackingToken(order.id, orderToken);
    }
    return {
      ok: true,
      order,
      request,
      orderTrackingToken: orderToken,
      alreadyConfirmed: Boolean(data.already_confirmed),
    };
  } catch (err) {
    return {
      ok: false,
      code: err?.code || 'CONFIRM_FAILED',
      reason: err?.message || 'Unable to confirm order.',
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

function renderSnapshotItems(container, request) {
  container.replaceChildren();
  for (const item of request.items) {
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
    container.appendChild(row);
  }
}

export function initWaiterRequestPage() {
  const submitBtn = document.getElementById('waiter-submit-btn');
  if (!submitBtn) return;

  const context = getTableContext();
  const tableLabel = formatTableLabel(context.table);

  const bgTable = document.getElementById('waiter-bg-table');
  const popupMeta = document.getElementById('waiter-popup-meta');
  const popupBodyTable = document.getElementById('waiter-popup-table');
  const noteInput = document.getElementById('waiter-note');
  const errorEl = document.getElementById('waiter-request-error');

  if (bgTable) bgTable.textContent = tableLabel;
  if (popupMeta) popupMeta.textContent = `${tableLabel} · ${context.restaurant}`;
  if (popupBodyTable) popupBodyTable.textContent = tableLabel;

  document.querySelectorAll('.note-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (noteInput) noteInput.value = chip.textContent.trim();
    });
  });

  let isSubmitting = false;

  submitBtn.addEventListener('click', async () => {
    if (isSubmitting) return;
    isSubmitting = true;
    submitBtn.disabled = true;
    submitBtn.setAttribute('aria-disabled', 'true');
    if (errorEl) errorEl.hidden = true;

    const result = await submitWaiterRequest({
      restaurant: context.restaurant,
      table: context.table,
      requestType: WAITER_REQUEST_TYPES.ASSISTANCE_ONLY,
      note: noteInput?.value || '',
      clearCartOnSuccess: false,
    });

    if (!result.ok) {
      isSubmitting = false;
      submitBtn.disabled = false;
      submitBtn.removeAttribute('aria-disabled');
      if (errorEl) {
        errorEl.hidden = false;
        errorEl.textContent = result.reason || 'Could not submit waiter request.';
      }
      return;
    }

    window.location.href = buildRouteUrl(ROUTES.waiterRequestSubmitted, {
      ...context,
      requestId: result.request.id,
      ...(result.trackingToken ? { token: result.trackingToken } : {}),
    });
  });
}

export async function initWaiterRequestSubmittedPage() {
  const numberEl = document.getElementById('wr-submitted-number');
  if (!numberEl) return;

  const context = getTableContext();
  const params = new URLSearchParams(window.location.search);
  const queryToken = params.get('token') || '';
  const queryReqId = params.get('requestId') || '';
  const token = queryToken || getWaiterTrackingToken(queryReqId, context);

  const headerTable = document.getElementById('wr-submitted-table-badge');
  const notFoundEl = document.getElementById('wr-submitted-not-found');
  const contentEl = document.getElementById('wr-submitted-content');
  const continueLink = document.getElementById('wr-submitted-continue-link');

  if (headerTable) headerTable.textContent = formatTableLabel(context.table);
  if (continueLink) continueLink.href = buildRouteUrl(ROUTES.menuMobile, context);
  numberEl.textContent = 'Loading...';

  const res = token
    ? await fetchWaiterRequestByToken(token)
    : { ok: false, reason: 'No tracking token found.' };

  if (!res.ok || !res.request) {
    document.title = 'Waiter Request Not Found — Kesar Courtyard';
    if (notFoundEl) notFoundEl.hidden = false;
    if (contentEl) contentEl.hidden = true;
    return;
  }

  const request = res.request;
  saveWaiterTrackingToken(request.id, token, {
    restaurant: request.restaurantId,
    table: request.tableNumber,
  });

  if (notFoundEl) notFoundEl.hidden = true;
  if (contentEl) contentEl.hidden = false;

  const tableLabel = formatTableLabel(request.tableNumber);
  const reqContext = { restaurant: request.restaurantId, table: request.tableNumber };

  document.title = `Waiter Request ${request.requestNumber} — ${
    request.restaurantName || 'Kesar Courtyard'
  }`;
  if (headerTable) headerTable.textContent = tableLabel;
  if (continueLink) continueLink.href = buildRouteUrl(ROUTES.menuMobile, reqContext);

  const badgeText = document.getElementById('wr-submitted-status-badge');
  const headline = document.getElementById('wr-submitted-headline');
  const desc = document.getElementById('wr-submitted-description');
  const tableRowValue = document.getElementById('wr-submitted-table-value');
  const timeEl = document.getElementById('wr-submitted-time');
  const typeEl = document.getElementById('wr-submitted-type');
  const noteRow = document.getElementById('wr-submitted-note-row');
  const noteText = document.getElementById('wr-submitted-note-text');
  const cartSummaryCard = document.getElementById('wr-submitted-cart-card');
  const cartItemsList = document.getElementById('wr-submitted-cart-items');
  const cartSubtotal = document.getElementById('wr-submitted-cart-subtotal');
  const cartGst = document.getElementById('wr-submitted-cart-gst');
  const cartTotal = document.getElementById('wr-submitted-cart-total');
  const trackLink = document.getElementById('wr-submitted-track-link');
  const footerHint = document.getElementById('wr-submitted-footer-hint');

  const isCartReview = request.requestType === WAITER_REQUEST_TYPES.CART_REVIEW;

  if (badgeText) {
    badgeText.textContent = isCartReview
      ? 'Awaiting Waiter Confirmation'
      : STATUS_META[request.status]?.badge || 'Request Sent';
  }
  if (headline) {
    headline.textContent = isCartReview
      ? 'Prepared Cart Sent to Waiter'
      : 'Waiter Request Submitted';
  }
  if (desc) {
    desc.textContent = isCartReview
      ? `Your prepared cart has been sent to our floor staff for ${tableLabel}. No kitchen order has been placed yet—your waiter will review and confirm your dishes with you.`
      : `We’ve notified our floor staff. A waiter will visit ${tableLabel} shortly to assist with your order.`;
  }

  numberEl.textContent = request.requestNumber;
  if (tableRowValue) tableRowValue.textContent = tableLabel;
  if (timeEl) timeEl.textContent = formatShortTime(request.createdAt);
  if (typeEl) {
    typeEl.textContent = isCartReview ? 'Prepared Cart Review' : 'In-Person Assistance';
  }

  if (noteRow && noteText) {
    if (request.note) {
      noteRow.hidden = false;
      noteText.textContent = request.note;
    } else {
      noteRow.hidden = true;
      noteText.textContent = '';
    }
  }

  if (cartSummaryCard && cartItemsList) {
    if (isCartReview && request.items.length > 0) {
      cartSummaryCard.hidden = false;
      renderSnapshotItems(cartItemsList, request);
      if (cartSubtotal) cartSubtotal.textContent = formatINR(request.subtotal);
      if (cartGst) cartGst.textContent = formatINR(request.gst);
      if (cartTotal) cartTotal.textContent = formatINR(request.total);
    } else {
      cartSummaryCard.hidden = true;
    }
  }

  if (trackLink) {
    trackLink.href = buildRouteUrl(ROUTES.waiterRequestStatus, {
      ...reqContext,
      requestId: request.id,
      token,
    });
  }

  if (footerHint) {
    footerHint.textContent = isCartReview
      ? 'Your waiter will confirm final dishes before sending anything to the kitchen.'
      : 'Need to add dishes while you wait? You can still prepare your cart.';
  }
}

function createWaiterStatusStepRow(statusKey, index, currentIdx, request) {
  const meta = STATUS_META[statusKey];
  const isCompletedAll = currentIdx === WAITER_REQUEST_STATUSES.length - 1;
  const isDone = index < currentIdx || (isCompletedAll && index === currentIdx);
  const isCurrent = index === currentIdx && !isCompletedAll;

  const li = document.createElement('li');
  li.className = `flex items-start gap-gutter-md${!isDone && !isCurrent ? ' opacity-60' : ''}`;
  li.dataset.status = statusKey;
  li.dataset.state = isDone ? 'done' : isCurrent ? 'current' : 'pending';

  const iconWrap = document.createElement('span');
  if (isDone) {
    iconWrap.className =
      'mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-light-tertiary-container text-light-on-tertiary-container';
    const icon = document.createElement('span');
    icon.className = 'material-symbols-outlined text-label-lg';
    icon.textContent = 'check';
    iconWrap.appendChild(icon);
  } else if (isCurrent) {
    iconWrap.className =
      'mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-light-primary text-light-on-primary';
    const icon = document.createElement('span');
    icon.className = 'material-symbols-outlined text-label-lg';
    icon.textContent = meta.icon;
    iconWrap.appendChild(icon);
  } else {
    iconWrap.className =
      'mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant';
    const dot = document.createElement('span');
    dot.className = 'h-2 w-2 rounded-full bg-light-outline';
    iconWrap.appendChild(dot);
  }

  const right = document.createElement('div');
  right.className = 'flex-1 flex flex-col';

  const topRow = document.createElement('div');
  topRow.className = 'flex items-center justify-between';

  const title = document.createElement('span');
  title.dataset.designTextToken = 'title-md';
  title.className = isDone
    ? 'font-title text-title-md text-light-on-surface'
    : isCurrent
      ? 'font-title text-title-md text-light-primary'
      : 'font-title text-title-md text-light-on-surface-variant';
  title.textContent = meta.label;
  topRow.appendChild(title);

  if (isCurrent) {
    const nowSpan = document.createElement('span');
    nowSpan.dataset.designTextToken = 'label-md';
    nowSpan.className = 'font-label text-label-md text-light-primary';
    nowSpan.textContent = request.updatedAt ? `Now · ${formatShortTime(request.updatedAt)}` : 'Now';
    topRow.appendChild(nowSpan);
  }

  right.appendChild(topRow);

  if (statusKey === 'ASSIGNED' && request.assignedWaiter && (isDone || isCurrent)) {
    const sub = document.createElement('span');
    sub.dataset.designTextToken = 'body-sm';
    sub.className = 'font-body text-body-sm text-light-on-surface-variant';
    sub.textContent = request.assignedWaiter;
    right.appendChild(sub);
  } else if (statusKey === 'ON_THE_WAY' && (isDone || isCurrent)) {
    const sub = document.createElement('span');
    sub.dataset.designTextToken = 'body-sm';
    sub.className = 'font-body text-body-sm text-light-on-surface-variant';
    sub.textContent = `Heading to ${formatTableLabel(request.tableNumber)}`;
    right.appendChild(sub);
  }

  li.appendChild(iconWrap);
  li.appendChild(right);
  return li;
}

export async function initWaiterRequestStatusPage() {
  const statusListEl = document.getElementById('wr-status-timeline');
  if (!statusListEl) return;

  const context = getTableContext();
  const params = new URLSearchParams(window.location.search);
  const queryToken = params.get('token') || '';
  const queryReqId = params.get('requestId') || '';
  const token = queryToken || getWaiterTrackingToken(queryReqId, context);

  const headerTitle = document.getElementById('wr-status-header-title');
  const headerTable = document.getElementById('wr-status-table-badge');
  const backLink = document.getElementById('wr-status-back-link');
  const notFoundEl = document.getElementById('wr-status-not-found');
  const contentEl = document.getElementById('wr-status-content');
  const footerEl = document.getElementById('wr-status-footer');

  if (headerTable) headerTable.textContent = formatTableLabel(context.table);
  if (backLink) backLink.href = buildRouteUrl(ROUTES.menuMobile, context);
  if (headerTitle) headerTitle.textContent = 'Loading request...';

  const res = token
    ? await fetchWaiterRequestByToken(token)
    : { ok: false, reason: 'No active waiter request tracking token found.' };

  if (!res.ok || !res.request) {
    document.title = 'Waiter Request Not Found — Kesar Courtyard';
    if (headerTitle) headerTitle.textContent = 'Waiter Assistance';
    if (notFoundEl) notFoundEl.hidden = false;
    if (contentEl) contentEl.hidden = true;
    if (footerEl) footerEl.hidden = true;
    return;
  }

  const simBox = document.getElementById('wr-sim-box');
  const simBtn = document.getElementById('wr-sim-confirm-btn');
  const simError = document.getElementById('wr-sim-error');
  const viewOrderLink = document.getElementById('wr-view-order-link');

  function renderWaiterStatus(request) {
    saveWaiterTrackingToken(request.id, token, {
      restaurant: request.restaurantId,
      table: request.tableNumber,
    });

    if (notFoundEl) notFoundEl.hidden = true;
    if (contentEl) contentEl.hidden = false;

    const tableLabel = formatTableLabel(request.tableNumber);
    const reqContext = { restaurant: request.restaurantId, table: request.tableNumber };
    const isCartReview = request.requestType === WAITER_REQUEST_TYPES.CART_REVIEW;

    document.title = `Waiter Assistance ${request.requestNumber} — ${
      request.restaurantName || 'Kesar Courtyard'
    }`;
    if (headerTitle) {
      headerTitle.textContent = `Waiter Assistance · ${request.requestNumber}`;
    }
    if (headerTable) headerTable.textContent = tableLabel;
    if (backLink) backLink.href = buildRouteUrl(ROUTES.menuMobile, reqContext);

    const badgeLabel = document.getElementById('wr-status-badge-label');
    const bannerTable = document.getElementById('wr-status-banner-table');
    const headline = document.getElementById('wr-status-headline');
    const subtitle = document.getElementById('wr-status-subtitle');

    const currentIdx = Math.max(0, WAITER_REQUEST_STATUSES.indexOf(request.status));
    if (badgeLabel) {
      badgeLabel.textContent = STATUS_META[request.status]?.badge || 'Request Sent';
    }
    if (bannerTable) bannerTable.textContent = tableLabel;

    const waiterName = request.assignedWaiter || 'A waiter';
    const headlineMap = {
      SENT: isCartReview
        ? 'Awaiting waiter confirmation'
        : 'Your waiter request was sent',
      ACCEPTED: 'Floor team accepted your request',
      ASSIGNED: `${waiterName} is assigned to your table`,
      ON_THE_WAY: `${waiterName} is heading to your table`,
      COMPLETED: request.linkedOrderId
        ? 'Reviewed order confirmed'
        : 'Waiter assistance completed',
    };

    if (headline) {
      headline.textContent = headlineMap[request.status] || 'Waiter assistance';
    }
    if (subtitle) {
      if (request.linkedOrderId) {
        subtitle.textContent = `Confirmed into kitchen order ${
          request.linkedOrderNumber || ''
        } for ${tableLabel}.`;
      } else if (isCartReview) {
        subtitle.textContent = `Awaiting waiter confirmation at ${tableLabel}. Your prepared cart has not been sent to the kitchen yet.`;
      } else {
        subtitle.textContent = `A member of our dining room team will assist you at ${tableLabel}.`;
      }
    }

    statusListEl.replaceChildren();
    WAITER_REQUEST_STATUSES.forEach((statusKey, idx) => {
      statusListEl.appendChild(createWaiterStatusStepRow(statusKey, idx, currentIdx, request));
    });

    const cartSection = document.getElementById('wr-status-cart-section');
    const cartItemsEl = document.getElementById('wr-status-cart-items');
    const cartSubtotalEl = document.getElementById('wr-status-cart-subtotal');
    const cartGstEl = document.getElementById('wr-status-cart-gst');
    const cartTotalEl = document.getElementById('wr-status-cart-total');
    const cartNoteEl = document.getElementById('wr-status-cart-note');
    const assistanceNoteSection = document.getElementById('wr-status-assistance-note');
    const assistanceNoteText = document.getElementById('wr-status-assistance-note-text');

    if (isCartReview && cartSection && cartItemsEl) {
      cartSection.hidden = false;
      if (assistanceNoteSection) assistanceNoteSection.hidden = true;
      renderSnapshotItems(cartItemsEl, request);
      if (cartSubtotalEl) cartSubtotalEl.textContent = formatINR(request.subtotal);
      if (cartGstEl) cartGstEl.textContent = formatINR(request.gst);
      if (cartTotalEl) cartTotalEl.textContent = formatINR(request.total);
      if (cartNoteEl) {
        cartNoteEl.hidden = !request.note;
        cartNoteEl.textContent = request.note ? `Note: ${request.note}` : '';
      }
    } else {
      if (cartSection) cartSection.hidden = true;
      if (assistanceNoteSection && assistanceNoteText) {
        if (request.note) {
          assistanceNoteSection.hidden = false;
          assistanceNoteText.textContent = request.note;
        } else {
          assistanceNoteSection.hidden = true;
        }
      }
    }

    if (!footerEl) return;

    if (request.linkedOrderId) {
      footerEl.hidden = false;
      if (simBox) simBox.hidden = true;
      if (viewOrderLink) {
        viewOrderLink.hidden = false;
        viewOrderLink.href = buildRouteUrl(ROUTES.orderConfirmation, {
          ...reqContext,
          orderId: request.linkedOrderId,
        });
        viewOrderLink.textContent = `View Confirmed Order (${
          request.linkedOrderNumber || 'Kitchen Status'
        })`;
      }
    } else if (isCartReview) {
      footerEl.hidden = false;
      if (simBox) simBox.hidden = false;
      if (viewOrderLink) viewOrderLink.hidden = true;
    } else {
      footerEl.hidden = true;
    }
  }

  let currentRequest = res.request;
  renderWaiterStatus(currentRequest);

  if (simBtn && !simBtn.dataset.bound) {
    simBtn.dataset.bound = '1';
    let isConfirming = false;
    simBtn.addEventListener('click', async () => {
      if (isConfirming) return;
      isConfirming = true;
      simBtn.disabled = true;
      simBtn.setAttribute('aria-disabled', 'true');
      if (simError) simError.hidden = true;

      const confirmRes = await confirmWaiterReviewedOrder(token);
      if (!confirmRes.ok) {
        isConfirming = false;
        simBtn.disabled = false;
        simBtn.removeAttribute('aria-disabled');
        if (simError) {
          simError.hidden = false;
          simError.textContent = confirmRes.reason || 'Unable to confirm order.';
        }
        return;
      }

      const reqContext = {
        restaurant: currentRequest.restaurantId,
        table: currentRequest.tableNumber,
      };
      window.location.href = buildRouteUrl(ROUTES.orderConfirmation, {
        ...reqContext,
        orderId: confirmRes.order.id,
        ...(confirmRes.orderTrackingToken
          ? { token: confirmRes.orderTrackingToken }
          : {}),
      });
    });
  }

  if (currentRequest.status === 'COMPLETED' && currentRequest.linkedOrderId) return;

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
      const nextRes = await fetchWaiterRequestByToken(token);
      if (nextRes.ok && nextRes.request) {
        if (
          nextRes.request.status !== currentRequest.status ||
          nextRes.request.updatedAt !== currentRequest.updatedAt ||
          nextRes.request.assignedWaiter !== currentRequest.assignedWaiter ||
          nextRes.request.linkedOrderId !== currentRequest.linkedOrderId
        ) {
          currentRequest = nextRes.request;
          renderWaiterStatus(currentRequest);
        }
        if (
          currentRequest.status === 'COMPLETED' &&
          (currentRequest.requestType !== WAITER_REQUEST_TYPES.CART_REVIEW ||
            currentRequest.linkedOrderId)
        ) {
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

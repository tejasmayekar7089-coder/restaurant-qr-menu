import { formatINR } from '../data/menu.js';
import { ROUTES, buildRouteUrl } from '../router.js';
import { apiRequest } from '../services/api.js';
import { handleAdminApiError, syncAdminSidebarBadges } from './adminAuth.js';
import { formatTableLabel } from './storage.js';
import {
  WAITER_REQUEST_STATUSES,
  WAITER_REQUEST_TYPES,
  mapApiWaiterRequestToViewModel,
} from './waiterRequests.js';

const FLOOR_STAFF_OPTIONS = Object.freeze([
  'Priya Nair',
  'Rohan Deshmukh',
  'Kabir Sharma',
  'Ananya Verma',
]);

const STATUS_BADGE_MAP = Object.freeze({
  SENT: {
    label: 'Request Sent',
    className:
      'rounded-full bg-light-error-container px-gutter-md py-0.5 font-label text-label-md text-light-on-error-container',
  },
  ACCEPTED: {
    label: 'Accepted',
    className:
      'rounded-full bg-light-secondary-container px-gutter-md py-0.5 font-label text-label-md text-light-on-secondary-container',
  },
  ASSIGNED: {
    label: 'Waiter Assigned',
    className:
      'rounded-full bg-light-secondary-container px-gutter-md py-0.5 font-label text-label-md text-light-on-secondary-container',
  },
  ON_THE_WAY: {
    label: 'Waiter On The Way',
    className:
      'rounded-full bg-light-secondary-container px-gutter-md py-0.5 font-label text-label-md text-light-on-secondary-container',
  },
  COMPLETED: {
    label: 'Completed',
    className:
      'rounded-full bg-light-tertiary-container px-gutter-md py-0.5 font-label text-label-md text-light-on-tertiary-container',
  },
});

const ACTION_STEPS = Object.freeze([
  { status: 'ACCEPTED', label: 'Accept Request' },
  { status: 'ASSIGNED', label: 'Waiter Assigned' },
  { status: 'ON_THE_WAY', label: 'Mark On The Way' },
  { status: 'COMPLETED', label: 'Mark Assistance Completed' },
]);

function formatTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

function createWaiterRequestCard(req, restaurantId, onMutate) {
  const isCartReview = req.requestType === WAITER_REQUEST_TYPES.CART_REVIEW;
  const currentIdx = WAITER_REQUEST_STATUSES.indexOf(req.status);
  const badgeInfo = STATUS_BADGE_MAP[req.status] || STATUS_BADGE_MAP.SENT;

  const article = document.createElement('article');
  article.className =
    'rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-gutter-xl flex flex-col gap-gutter-lg';
  article.dataset.requestId = req.id;

  const top = document.createElement('div');
  top.className =
    'flex items-start justify-between gap-gutter-lg border-b border-light-outline-variant pb-gutter-lg';

  const left = document.createElement('div');
  left.className = 'flex items-center gap-gutter-md';

  const tableSquare = document.createElement('span');
  tableSquare.className = isCartReview
    ? 'inline-flex h-12 w-12 items-center justify-center rounded-md bg-light-primary text-light-on-primary font-mono text-mono-md tabular-nums'
    : 'inline-flex h-12 w-12 items-center justify-center rounded-md bg-light-surface-container text-light-primary font-mono text-mono-md tabular-nums';
  tableSquare.textContent = `T-${String(req.tableNumber).padStart(2, '0')}`;

  const titleBox = document.createElement('div');
  const titleRow = document.createElement('div');
  titleRow.className = 'flex flex-wrap items-center gap-gutter-sm';

  const h2 = document.createElement('h2');
  h2.dataset.designTextToken = 'title-lg';
  h2.className = 'font-title text-title-lg text-light-on-surface';
  h2.textContent = `Request ${req.requestNumber} · ${formatTableLabel(req.tableNumber)}`;

  const statusPill = document.createElement('span');
  statusPill.className = badgeInfo.className;
  statusPill.textContent = badgeInfo.label;

  titleRow.appendChild(h2);
  titleRow.appendChild(statusPill);

  const metaP = document.createElement('p');
  metaP.dataset.designTextToken = 'body-sm';
  metaP.className = 'font-body text-body-sm text-light-on-surface-variant';
  const typeDesc = isCartReview
    ? `Prepared cart review (Est. ${formatINR(req.total)} incl. GST)`
    : 'In-person assistance (No cart attached)';
  const waiterDesc = req.assignedWaiter ? ` · Assigned: ${req.assignedWaiter}` : '';
  metaP.textContent = `Requested at ${formatTime(req.createdAt)} · ${typeDesc}${waiterDesc}`;

  titleBox.appendChild(titleRow);
  titleBox.appendChild(metaP);
  left.appendChild(tableSquare);
  left.appendChild(titleBox);

  const assignWrap = document.createElement('div');
  assignWrap.className = 'flex items-center gap-gutter-sm';
  const assignLabel = document.createElement('label');
  assignLabel.className = 'flex items-center gap-gutter-xs';
  const assignText = document.createElement('span');
  assignText.dataset.designTextToken = 'label-md';
  assignText.className = 'font-label text-label-md text-light-on-surface-variant';
  assignText.textContent = 'Waiter:';

  const select = document.createElement('select');
  select.setAttribute('aria-label', `Assign waiter for ${req.requestNumber}`);
  select.className =
    'rounded-sm border border-light-outline-variant bg-light-surface-container-lowest px-gutter-sm py-gutter-xs font-label text-label-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary';
  select.disabled = req.status === 'COMPLETED';

  const placeholderOpt = document.createElement('option');
  placeholderOpt.value = '';
  placeholderOpt.textContent = 'Select waiter...';
  if (!req.assignedWaiter) placeholderOpt.selected = true;
  select.appendChild(placeholderOpt);

  for (const waiter of FLOOR_STAFF_OPTIONS) {
    const opt = document.createElement('option');
    opt.value = waiter;
    opt.textContent = waiter;
    if (req.assignedWaiter === waiter) opt.selected = true;
    select.appendChild(opt);
  }

  select.addEventListener('change', async () => {
    if (!select.value) return;
    await onMutate(req.id, { assigned_waiter_name: select.value });
  });

  assignLabel.appendChild(assignText);
  assignLabel.appendChild(select);
  assignWrap.appendChild(assignLabel);

  top.appendChild(left);
  top.appendChild(assignWrap);
  article.appendChild(top);

  if (isCartReview) {
    const cartBox = document.createElement('div');
    cartBox.className =
      'rounded-sm bg-light-surface-container-low border border-light-outline-variant p-gutter-lg flex items-center justify-between gap-gutter-lg';

    const cartInfo = document.createElement('div');
    cartInfo.className = 'flex flex-col gap-gutter-xs';

    const cap = document.createElement('span');
    cap.dataset.designTextToken = 'label-md';
    cap.className = 'font-label text-label-md text-light-on-surface-variant';
    cap.textContent = req.linkedOrderId
      ? `Prepared Cart · Linked to Order ${req.linkedOrderNumber}`
      : 'Prepared Cart Snapshot (Awaiting Confirmation — Not Sent to Kitchen)';

    const itemsLine = document.createElement('p');
    itemsLine.dataset.designTextToken = 'body-md';
    itemsLine.className = 'font-body text-body-md text-light-on-surface';
    itemsLine.textContent = req.items
      .map((i) => `${i.quantity}× ${i.name} (${formatINR(i.lineTotal)})`)
      .join(', ');

    const estLine = document.createElement('p');
    estLine.dataset.designTextToken = 'mono-sm';
    estLine.className = 'font-mono text-mono-sm text-light-on-surface-variant tabular-nums';
    estLine.textContent = `Subtotal ${formatINR(req.subtotal)} · GST (5%) ${formatINR(
      req.gst
    )} · Est. Total ${formatINR(req.total)}`;

    cartInfo.appendChild(cap);
    cartInfo.appendChild(itemsLine);
    cartInfo.appendChild(estLine);

    if (req.note) {
      const noteP = document.createElement('p');
      noteP.dataset.designTextToken = 'body-sm';
      noteP.className = 'font-body text-body-sm text-light-on-surface-variant';
      noteP.textContent = `Note: "${req.note}"`;
      cartInfo.appendChild(noteP);
    }

    cartBox.appendChild(cartInfo);

    if (req.linkedOrderId) {
      const viewOrderBtn = document.createElement('a');
      viewOrderBtn.href = buildRouteUrl(ROUTES.adminOrderReview, {
        restaurant: restaurantId,
        orderId: req.linkedOrderId,
      });
      viewOrderBtn.className =
        'shrink-0 inline-flex items-center gap-gutter-xs rounded-sm border border-light-outline-variant bg-light-surface-container-lowest px-gutter-lg py-gutter-sm font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low';
      viewOrderBtn.textContent = `View Order ${req.linkedOrderNumber}`;
      cartBox.appendChild(viewOrderBtn);
    }

    article.appendChild(cartBox);
  } else if (req.note) {
    const noteP = document.createElement('p');
    noteP.dataset.designTextToken = 'body-md';
    noteP.className = 'font-body text-body-md text-light-on-surface-variant';
    noteP.textContent = `Guest note: "${req.note}"`;
    article.appendChild(noteP);
  }

  const actionsWrap = document.createElement('div');
  actionsWrap.className = 'flex flex-wrap items-center gap-gutter-sm';

  for (const step of ACTION_STEPS) {
    const stepIdx = WAITER_REQUEST_STATUSES.indexOf(step.status);
    const isCurrent = stepIdx === currentIdx;
    const isAllowed = stepIdx > currentIdx;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.actionStatus = step.status;
    btn.textContent = step.label;

    if (isCurrent) {
      btn.disabled = true;
      btn.className =
        'rounded-sm border-2 border-light-primary px-gutter-md py-gutter-xs font-label text-label-md text-light-primary bg-light-surface-container-low';
    } else if (!isAllowed) {
      btn.disabled = true;
      btn.className =
        'rounded-sm border border-light-outline-variant px-gutter-md py-gutter-xs font-label text-label-md text-light-on-surface-variant bg-light-surface-container-low opacity-60 cursor-not-allowed';
    } else if (stepIdx === currentIdx + 1) {
      btn.className =
        'rounded-sm bg-light-primary px-gutter-lg py-gutter-xs font-label text-label-md text-light-on-primary hover:bg-light-primary-container';
    } else {
      btn.className =
        'rounded-sm border border-light-outline-variant px-gutter-md py-gutter-xs font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low';
    }

    btn.addEventListener('click', async () => {
      const selectedWaiter = select.value || req.assignedWaiter || null;
      await onMutate(req.id, {
        status: step.status,
        ...(selectedWaiter ? { assigned_waiter_name: selectedWaiter } : {}),
      });
    });

    actionsWrap.appendChild(btn);
  }

  article.appendChild(actionsWrap);
  return article;
}

export async function initAdminWaiterRequestsPage(session) {
  const listEl = document.getElementById('waiter-requests-list');
  if (!listEl || !session) return;

  const restaurantId = session.restaurantId;
  const feedbackEl = document.getElementById('waiter-requests-feedback');
  const refreshBtn = document.getElementById('waiter-requests-refresh');

  async function render(feedbackInfo = null) {
    if (feedbackEl && feedbackInfo) {
      feedbackEl.hidden = false;
      feedbackEl.className = feedbackInfo.ok
        ? 'rounded-sm border border-light-outline-variant bg-light-surface-container-low px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface'
        : 'rounded-sm border border-light-error bg-light-error-container px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-error-container';
      feedbackEl.textContent = feedbackInfo.message;
    }

    let pageData;
    try {
      const [, wrData] = await Promise.all([
        syncAdminSidebarBadges(),
        apiRequest('/api/admin/waiter-requests?page=1&page_size=50', { auth: true }),
      ]);
      pageData = wrData;
    } catch (err) {
      if (handleAdminApiError(err)) return;
      listEl.replaceChildren();
      const errCard = document.createElement('div');
      errCard.className =
        'rounded-md border border-light-error bg-light-error-container p-gutter-xl text-light-on-error-container';
      errCard.textContent = err?.message || 'Unable to load waiter requests.';
      listEl.appendChild(errCard);
      return;
    }

    const requests = Array.isArray(pageData.items)
      ? pageData.items.map(mapApiWaiterRequestToViewModel).filter(Boolean)
      : [];
    listEl.replaceChildren();

    if (requests.length === 0) {
      const emptyCard = document.createElement('div');
      emptyCard.className =
        'rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-gutter-2xl text-center';
      const p = document.createElement('p');
      p.dataset.designTextToken = 'body-md';
      p.className = 'font-body text-body-md text-light-on-surface-variant';
      p.textContent = `No incoming waiter requests for ${
        session.restaurantName || restaurantId
      } yet.`;
      emptyCard.appendChild(p);
      listEl.appendChild(emptyCard);
      return;
    }

    for (const req of requests) {
      listEl.appendChild(
        createWaiterRequestCard(req, restaurantId, async (requestId, payload) => {
          try {
            const updatedRaw = await apiRequest(`/api/admin/waiter-requests/${requestId}`, {
              method: 'PATCH',
              auth: true,
              body: payload,
            });
            const updated = mapApiWaiterRequestToViewModel(updatedRaw);
            await render({
              ok: true,
              message: `Updated ${updated.requestNumber} (${updated.status}).`,
            });
          } catch (err) {
            if (handleAdminApiError(err)) return;
            await render({
              ok: false,
              message: err?.message || 'Action failed.',
            });
          }
        })
      );
    }
  }

  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      if (feedbackEl) feedbackEl.hidden = true;
      render();
    });
  }

  await render();
}

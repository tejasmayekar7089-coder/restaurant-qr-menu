import {
  FALLBACK_DISH_IMAGE,
  attachDishImageFallback,
  formatINR,
  getDishById,
  getLiveGstRate,
  setLiveCatalog,
} from '../data/menu.js';
import { ROUTES, buildRouteUrl } from '../router.js';
import { apiRequest } from '../services/api.js';
import { submitDirectOrder } from './orders.js';
import {
  ORDERING_MODES,
  clearCart,
  clearSubmissionAttempt,
  formatTableLabel,
  getTableContext,
  loadCart,
  loadCartNotes,
  loadOrderingMode,
  saveCart,
  saveCartNotes,
  saveOrderingMode,
} from './storage.js';
import { WAITER_REQUEST_TYPES, submitWaiterRequest } from './waiterRequests.js';

export function getCartItems(context = getTableContext()) {
  const raw = loadCart(context);
  return raw
    .map((entry) => {
      const dish = getDishById(entry.dishId);
      if (!dish || !dish.available) return null;
      return {
        dish,
        quantity: entry.quantity,
        lineTotal: Math.round(dish.price * entry.quantity * 100) / 100,
      };
    })
    .filter(Boolean);
}

export function getCartTotals(context = getTableContext()) {
  const items = getCartItems(context);
  const gstRate = getLiveGstRate();
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = Math.round(items.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100;
  const gst = Math.round(subtotal * gstRate * 100) / 100;
  const grandTotal = Math.round((subtotal + gst) * 100) / 100;
  return {
    items,
    itemCount,
    distinctCount: items.length,
    subtotal,
    gstRate,
    gst,
    grandTotal,
  };
}

export function addToCart(dishId, quantity = 1, context = getTableContext()) {
  const dish = getDishById(dishId);
  if (!dish) {
    return { ok: false, reason: 'Dish not found.' };
  }
  if (!dish.available) {
    return { ok: false, reason: 'This dish is currently unavailable.' };
  }

  const parsedQty = Number.parseInt(quantity, 10);
  const delta = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 1;

  const current = loadCart(context);
  const existing = current.find(
    (item) => item.dishId === dish.id || item.dishId === dish.uuid
  );
  if (existing) {
    existing.dishId = dish.id;
    existing.quantity = Math.min(50, existing.quantity + delta);
  } else {
    current.push({ dishId: dish.id, quantity: Math.min(50, delta) });
  }

  saveCart(current, context);
  return { ok: true, totals: getCartTotals(context) };
}

export function updateItemQuantity(dishId, quantity, context = getTableContext()) {
  const parsedQty = Number.parseInt(quantity, 10);
  const current = loadCart(context);

  if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
    saveCart(
      current.filter((item) => item.dishId !== dishId),
      context
    );
  } else {
    const next = current.map((item) =>
      item.dishId === dishId ? { ...item, quantity: Math.min(50, parsedQty) } : item
    );
    saveCart(next, context);
  }

  return getCartTotals(context);
}

export function removeFromCart(dishId, context = getTableContext()) {
  const current = loadCart(context).filter((item) => item.dishId !== dishId);
  saveCart(current, context);
  return getCartTotals(context);
}

export function emptyCart(context = getTableContext()) {
  clearCart(context);
  return getCartTotals(context);
}

export function getOrderingMode(context = getTableContext()) {
  return loadOrderingMode(context);
}

export function setOrderingMode(mode, context = getTableContext()) {
  return saveOrderingMode(mode, context);
}

export function getCartNotes(context = getTableContext()) {
  return loadCartNotes(context);
}

export function setCartNotes(notes, context = getTableContext()) {
  return saveCartNotes(notes, context);
}

function createDietaryIndicator(dietary) {
  const isNonVeg = dietary === 'non-veg';
  const outer = document.createElement('span');
  outer.className = `inline-flex h-3.5 w-3.5 items-center justify-center rounded-xs border ${
    isNonVeg ? 'border-non-veg' : 'border-veg'
  } shrink-0`;
  outer.setAttribute('aria-label', isNonVeg ? 'Non-Vegetarian' : 'Vegetarian');

  const dot = document.createElement('span');
  dot.className = `h-1.5 w-1.5 rounded-full ${isNonVeg ? 'bg-non-veg' : 'bg-veg'}`;
  outer.appendChild(dot);
  return outer;
}

function createCartRow(item, onUpdate) {
  const { dish, quantity } = item;

  const row = document.createElement('div');
  row.className = 'p-gutter-lg flex items-center justify-between gap-gutter-md';
  row.dataset.dishId = dish.id;

  const left = document.createElement('div');
  left.className = 'flex items-start gap-gutter-md min-w-0';

  const img = document.createElement('img');
  img.src = dish.image || FALLBACK_DISH_IMAGE;
  img.alt = dish.name;
  img.className =
    'h-14 w-14 rounded-sm object-cover border border-light-outline-variant shrink-0';
  attachDishImageFallback(img);

  const info = document.createElement('div');
  info.className = 'min-w-0';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'flex items-center gap-gutter-xs';
  titleWrap.appendChild(createDietaryIndicator(dish.dietary));

  const title = document.createElement('h2');
  title.dataset.designTextToken = 'title-md';
  title.className = 'font-title text-title-md text-light-on-surface truncate';
  title.textContent = dish.name;
  titleWrap.appendChild(title);

  const unitPrice = document.createElement('p');
  unitPrice.dataset.designTextToken = 'mono-sm';
  unitPrice.className =
    'font-mono text-mono-sm text-light-on-surface-variant tabular-nums pt-gutter-xs';
  unitPrice.textContent = `${formatINR(dish.price)} each`;

  info.appendChild(titleWrap);
  info.appendChild(unitPrice);
  left.appendChild(img);
  left.appendChild(info);

  const controls = document.createElement('div');
  controls.className = 'flex items-center gap-gutter-sm shrink-0';

  const stepper = document.createElement('div');
  stepper.className =
    'inline-flex items-center gap-gutter-sm rounded-sm border border-light-outline-variant bg-light-surface-container-low px-gutter-xs py-0.5';

  const decBtn = document.createElement('button');
  decBtn.type = 'button';
  decBtn.setAttribute('aria-label', `Decrease quantity of ${dish.name}`);
  decBtn.className =
    'qty-dec px-gutter-xs text-title-md text-light-on-surface hover:text-light-primary';
  decBtn.textContent = '−';
  decBtn.addEventListener('click', () => onUpdate('dec', dish.id, quantity));

  const qtySpan = document.createElement('span');
  qtySpan.dataset.designTextToken = 'mono-md';
  qtySpan.className =
    'qty-val font-mono text-mono-md text-light-on-surface tabular-nums min-w-[1.5ch] text-center';
  qtySpan.textContent = String(quantity);

  const incBtn = document.createElement('button');
  incBtn.type = 'button';
  incBtn.setAttribute('aria-label', `Increase quantity of ${dish.name}`);
  incBtn.className =
    'qty-inc px-gutter-xs text-title-md text-light-on-surface hover:text-light-primary';
  incBtn.textContent = '+';
  incBtn.addEventListener('click', () => onUpdate('inc', dish.id, quantity));

  stepper.appendChild(decBtn);
  stepper.appendChild(qtySpan);
  stepper.appendChild(incBtn);

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.setAttribute('aria-label', `Remove ${dish.name} from cart`);
  removeBtn.className =
    'remove-item p-gutter-xs text-light-on-surface-variant hover:text-light-error';
  const removeIcon = document.createElement('span');
  removeIcon.className = 'material-symbols-outlined text-title-md';
  removeIcon.setAttribute('aria-hidden', 'true');
  removeIcon.textContent = 'delete';
  removeBtn.appendChild(removeIcon);
  removeBtn.addEventListener('click', () => onUpdate('remove', dish.id, quantity));

  controls.appendChild(stepper);
  controls.appendChild(removeBtn);

  row.appendChild(left);
  row.appendChild(controls);
  return row;
}

function createEmptyCartView(context) {
  const wrap = document.createElement('div');
  wrap.className = 'p-gutter-2xl text-center flex flex-col items-center gap-gutter-md';

  const icon = document.createElement('span');
  icon.className = 'material-symbols-outlined text-headline-lg text-light-on-surface-variant';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = 'shopping_bag';

  const heading = document.createElement('p');
  heading.dataset.designTextToken = 'title-md';
  heading.className = 'font-title text-title-md text-light-on-surface';
  heading.textContent = 'Your cart is empty';

  const desc = document.createElement('p');
  desc.dataset.designTextToken = 'body-sm';
  desc.className = 'font-body text-body-sm text-light-on-surface-variant';
  desc.textContent = 'Add freshly prepared dishes from the menu to get started.';

  const backLink = document.createElement('a');
  backLink.href = buildRouteUrl(ROUTES.menuMobile, context);
  backLink.className =
    'inline-flex items-center gap-gutter-xs rounded-sm bg-light-primary px-gutter-lg py-gutter-sm font-label text-label-lg text-light-on-primary hover:bg-light-primary-container';
  backLink.textContent = 'Browse Menu';

  wrap.appendChild(icon);
  wrap.appendChild(heading);
  wrap.appendChild(desc);
  wrap.appendChild(backLink);
  return wrap;
}

export async function initCartPage() {
  const itemsSection = document.getElementById('cart-items-list');
  if (!itemsSection) return;

  const context = getTableContext();
  const tableLabel = formatTableLabel(context.table);

  const tableBadge = document.getElementById('cart-table-badge');
  const modeHeading = document.getElementById('cart-mode-heading');
  const btnDirect = document.getElementById('cart-mode-direct');
  const btnWaiter = document.getElementById('cart-mode-waiter');
  const helper = document.getElementById('mode-helper');
  const notesInput = document.getElementById('cart-notes');
  const subtotalLabel = document.getElementById('cart-subtotal-label');
  const subtotalValue = document.getElementById('cart-subtotal-value');
  const gstValue = document.getElementById('cart-gst-value');
  const totalValue = document.getElementById('cart-total-value');
  const cta = document.getElementById('primary-cart-cta');
  const ctaIcon = document.getElementById('primary-cart-icon');
  const ctaLabel = document.getElementById('primary-cart-label');
  const phaseNotice = document.getElementById('cart-phase-notice');

  if (tableBadge) tableBadge.textContent = tableLabel;
  if (modeHeading) modeHeading.textContent = `Ordering Mode for ${tableLabel}`;

  // Sync catalog prices and availability from PostgreSQL API before checkout
  let catalogLoaded = true;
  try {
    const menuData = await apiRequest(
      `/api/menu/${encodeURIComponent(context.restaurant)}`
    );
    setLiveCatalog(menuData.items, menuData.restaurant?.gst_rate);
  } catch (err) {
    catalogLoaded = false;
    if (phaseNotice) {
      phaseNotice.hidden = false;
      phaseNotice.textContent =
        err?.message || 'Unable to load latest restaurant prices from server.';
    }
  }

  if (notesInput) {
    notesInput.value = getCartNotes(context);
    notesInput.addEventListener('input', () => {
      setCartNotes(notesInput.value, context);
      clearSubmissionAttempt('direct_order', context);
      clearSubmissionAttempt('wr_cart', context);
    });
  }

  let currentMode = getOrderingMode(context);
  let isSubmitting = false;

  const ACTIVE_MODE_CLASS =
    'rounded-sm border-2 border-light-primary bg-light-surface-container-low px-gutter-md py-gutter-sm text-center font-label text-label-md text-light-primary';
  const INACTIVE_MODE_CLASS =
    'rounded-sm border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm text-center font-label text-label-md text-light-on-surface-variant hover:bg-light-surface-container-low';

  function renderModeAndCta(totals) {
    const isDirect = currentMode === ORDERING_MODES.DIRECT;
    const isEmpty = totals.itemCount === 0;

    if (btnDirect && btnWaiter) {
      btnDirect.className = isDirect ? ACTIVE_MODE_CLASS : INACTIVE_MODE_CLASS;
      btnWaiter.className = isDirect ? INACTIVE_MODE_CLASS : ACTIVE_MODE_CLASS;
      btnDirect.setAttribute('aria-pressed', String(isDirect));
      btnWaiter.setAttribute('aria-pressed', String(!isDirect));
    }

    if (helper) {
      helper.textContent = isDirect
        ? `Your order will be sent directly to the kitchen for ${tableLabel} without waiting for a waiter.`
        : `Your prepared cart will be sent to a waiter who will confirm and submit your order at ${tableLabel}.`;
    }

    if (cta && ctaLabel && ctaIcon) {
      ctaIcon.textContent = isDirect ? 'check_circle' : 'room_service';
      ctaLabel.textContent = isDirect
        ? `Place Order Directly · ${formatINR(totals.grandTotal)}`
        : 'Request Waiter to Confirm Order';

      if (isEmpty || !catalogLoaded) {
        cta.disabled = true;
        cta.setAttribute('aria-disabled', 'true');
        cta.className =
          'w-full inline-flex items-center justify-center gap-gutter-sm rounded-sm bg-light-surface-container-highest px-gutter-xl py-gutter-md text-light-on-surface-variant cursor-not-allowed opacity-75';
      } else {
        cta.disabled = false;
        cta.removeAttribute('aria-disabled');
        cta.className =
          'w-full inline-flex items-center justify-center gap-gutter-sm rounded-sm bg-light-primary px-gutter-xl py-gutter-md text-light-on-primary hover:bg-light-primary-container';
      }
    }
  }

  function renderCart() {
    const totals = getCartTotals(context);
    itemsSection.replaceChildren();

    if (totals.items.length === 0) {
      itemsSection.appendChild(createEmptyCartView(context));
    } else {
      for (const item of totals.items) {
        itemsSection.appendChild(
          createCartRow(item, (action, dishId, qty) => {
            if (action === 'inc') {
              updateItemQuantity(dishId, qty + 1, context);
            } else if (action === 'dec') {
              updateItemQuantity(dishId, qty - 1, context);
            } else if (action === 'remove') {
              removeFromCart(dishId, context);
            }
            clearSubmissionAttempt('direct_order', context);
            clearSubmissionAttempt('wr_cart', context);
            if (phaseNotice) phaseNotice.hidden = true;
            renderCart();
          })
        );
      }
    }

    if (subtotalLabel) {
      const noun = totals.itemCount === 1 ? 'item' : 'items';
      subtotalLabel.textContent = `Subtotal (${totals.itemCount} ${noun})`;
    }
    if (subtotalValue) subtotalValue.textContent = formatINR(totals.subtotal);
    if (gstValue) gstValue.textContent = formatINR(totals.gst);
    if (totalValue) totalValue.textContent = formatINR(totals.grandTotal);

    renderModeAndCta(totals);
  }

  if (btnDirect) {
    btnDirect.addEventListener('click', () => {
      currentMode = setOrderingMode(ORDERING_MODES.DIRECT, context);
      if (phaseNotice) phaseNotice.hidden = true;
      renderModeAndCta(getCartTotals(context));
    });
  }

  if (btnWaiter) {
    btnWaiter.addEventListener('click', () => {
      currentMode = setOrderingMode(ORDERING_MODES.WAITER_ASSISTED, context);
      if (phaseNotice) phaseNotice.hidden = true;
      renderModeAndCta(getCartTotals(context));
    });
  }

  if (cta) {
    cta.addEventListener('click', async () => {
      if (isSubmitting || !catalogLoaded) return;
      const totals = getCartTotals(context);
      if (totals.itemCount === 0) return;

      if (currentMode !== ORDERING_MODES.DIRECT) {
        isSubmitting = true;
        cta.disabled = true;
        cta.setAttribute('aria-disabled', 'true');
        if (ctaLabel) ctaLabel.textContent = 'Sending Request...';

        const reqResult = await submitWaiterRequest({
          restaurant: context.restaurant,
          table: context.table,
          requestType: WAITER_REQUEST_TYPES.CART_REVIEW,
          items: loadCart(context),
          note: getCartNotes(context),
          clearCartOnSuccess: true,
        });

        if (!reqResult.ok) {
          isSubmitting = false;
          renderModeAndCta(getCartTotals(context));
          if (phaseNotice) {
            phaseNotice.hidden = false;
            phaseNotice.textContent = reqResult.reason || 'Unable to send waiter request.';
          }
          return;
        }

        window.location.href = buildRouteUrl(ROUTES.waiterRequestSubmitted, {
          ...context,
          requestId: reqResult.request.id,
          ...(reqResult.trackingToken ? { token: reqResult.trackingToken } : {}),
        });
        return;
      }

      isSubmitting = true;
      cta.disabled = true;
      cta.setAttribute('aria-disabled', 'true');
      if (ctaLabel) ctaLabel.textContent = 'Placing Order...';

      const result = await submitDirectOrder({
        restaurant: context.restaurant,
        table: context.table,
        mode: currentMode,
        items: loadCart(context),
        notes: getCartNotes(context),
        clearCartOnSuccess: true,
      });

      if (!result.ok) {
        isSubmitting = false;
        renderModeAndCta(getCartTotals(context));
        if (phaseNotice) {
          phaseNotice.hidden = false;
          phaseNotice.textContent = result.reason || 'Unable to submit order.';
        }
        return;
      }

      window.location.href = buildRouteUrl(ROUTES.orderConfirmation, {
        ...context,
        orderId: result.order.id,
        ...(result.trackingToken ? { token: result.trackingToken } : {}),
      });
    });
  }

  renderCart();
}

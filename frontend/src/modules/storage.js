import { DEFAULT_RESTAURANT, DEFAULT_TABLE, getDishById } from '../data/menu.js';

export const ORDERING_MODES = Object.freeze({
  DIRECT: 'DIRECT',
  WAITER_ASSISTED: 'WAITER_ASSISTED',
});

const STORAGE_PREFIX = 'kesar_qr_v1';
const MAX_ITEM_QTY = 50;
const MAX_NOTE_LEN = 300;

function sanitizeSlug(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return cleaned || fallback;
}

function sanitizeTable(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12);
  return cleaned || fallback;
}

export function getTableContext(search = window.location.search) {
  const params = new URLSearchParams(search);
  const restaurant = sanitizeSlug(params.get('restaurant'), DEFAULT_RESTAURANT.slug);
  const table = sanitizeTable(params.get('table'), DEFAULT_TABLE);
  return { restaurant, table };
}

export function formatTableLabel(table) {
  const raw = sanitizeTable(table, DEFAULT_TABLE);
  if (/^\d+$/.test(raw)) {
    return `Table ${raw.padStart(2, '0')}`;
  }
  if (/^table/i.test(raw)) return raw;
  return `Table ${raw}`;
}

function sessionKey(context, suffix) {
  const ctx = context || getTableContext();
  return `${STORAGE_PREFIX}:${ctx.restaurant}:${ctx.table}:${suffix}`;
}

function safeReadJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function safeWriteJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota restrictions gracefully
  }
}

export function validateCartItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  const merged = new Map();

  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const dish = getDishById(entry.dishId);
    if (!dish || !dish.available) continue;

    const parsedQty = Number.parseInt(entry.quantity, 10);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) continue;

    const existingQty = merged.get(dish.id) || 0;
    const clampedQty = Math.min(MAX_ITEM_QTY, existingQty + parsedQty);
    merged.set(dish.id, clampedQty);
  }

  return Array.from(merged.entries()).map(([dishId, quantity]) => ({
    dishId,
    quantity,
  }));
}

export function loadCart(context = getTableContext()) {
  const key = sessionKey(context, 'cart');
  const raw = safeReadJson(key, []);
  const validated = validateCartItems(raw);
  if (Array.isArray(raw) && validated.length !== raw.length) {
    safeWriteJson(key, validated);
  }
  return validated;
}

export function saveCart(items, context = getTableContext()) {
  const validated = validateCartItems(items);
  safeWriteJson(sessionKey(context, 'cart'), validated);
  return validated;
}

export function clearCart(context = getTableContext()) {
  safeWriteJson(sessionKey(context, 'cart'), []);
  return [];
}

export function loadOrderingMode(context = getTableContext()) {
  try {
    const raw = window.localStorage.getItem(sessionKey(context, 'mode'));
    if (raw === ORDERING_MODES.DIRECT || raw === ORDERING_MODES.WAITER_ASSISTED) {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return ORDERING_MODES.DIRECT;
}

export function saveOrderingMode(mode, context = getTableContext()) {
  const valid =
    mode === ORDERING_MODES.WAITER_ASSISTED
      ? ORDERING_MODES.WAITER_ASSISTED
      : ORDERING_MODES.DIRECT;
  try {
    window.localStorage.setItem(sessionKey(context, 'mode'), valid);
  } catch {
    // Ignore storage access errors
  }
  return valid;
}

export function loadCartNotes(context = getTableContext()) {
  try {
    const raw = window.localStorage.getItem(sessionKey(context, 'notes'));
    return typeof raw === 'string' ? raw.slice(0, MAX_NOTE_LEN) : '';
  } catch {
    return '';
  }
}

export function saveCartNotes(notes, context = getTableContext()) {
  const clean = typeof notes === 'string' ? notes.slice(0, MAX_NOTE_LEN) : '';
  try {
    window.localStorage.setItem(sessionKey(context, 'notes'), clean);
  } catch {
    // Ignore storage access errors
  }
  return clean;
}

// ---------------------------------------------------------------------------
// Transient sessionStorage helpers for tracking tokens & lost-response recovery
// Never saved in localStorage; cleared when submission succeeds or session ends.
// ---------------------------------------------------------------------------

function generateRandomSecret(prefix) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function getOrCreateSubmissionAttempt(kind, context = getTableContext()) {
  const key = `${sessionKey(context, `pending_${kind}`)}`;
  try {
    const existingRaw = window.sessionStorage?.getItem(key);
    if (existingRaw) {
      const parsed = JSON.parse(existingRaw);
      if (parsed?.idempotencyKey && parsed?.recoverySecret) {
        return parsed;
      }
    }
    const created = {
      idempotencyKey: generateRandomSecret(kind),
      recoverySecret: `${generateRandomSecret('rec')}_${generateRandomSecret('s')}`,
    };
    window.sessionStorage?.setItem(key, JSON.stringify(created));
    return created;
  } catch {
    return {
      idempotencyKey: generateRandomSecret(kind),
      recoverySecret: `${generateRandomSecret('rec')}_${generateRandomSecret('s')}`,
    };
  }
}

export function clearSubmissionAttempt(kind, context = getTableContext()) {
  const key = `${sessionKey(context, `pending_${kind}`)}`;
  try {
    window.sessionStorage?.removeItem(key);
  } catch {
    // Ignore sessionStorage errors
  }
}

export function saveOrderTrackingToken(orderId, trackingToken) {
  if (!orderId || !trackingToken) return;
  try {
    window.sessionStorage?.setItem(`${STORAGE_PREFIX}:order_token:${orderId}`, trackingToken);
    window.sessionStorage?.setItem(`${STORAGE_PREFIX}:last_order_token`, trackingToken);
  } catch {
    // Ignore sessionStorage errors
  }
}

export function getOrderTrackingToken(orderId = '') {
  try {
    if (orderId) {
      const byId = window.sessionStorage?.getItem(`${STORAGE_PREFIX}:order_token:${orderId}`);
      if (byId) return byId;
    }
    return window.sessionStorage?.getItem(`${STORAGE_PREFIX}:last_order_token`) || '';
  } catch {
    return '';
  }
}

export function saveWaiterTrackingToken(requestId, trackingToken, context = getTableContext()) {
  if (!trackingToken) return;
  try {
    if (requestId) {
      window.sessionStorage?.setItem(`${STORAGE_PREFIX}:wr_token:${requestId}`, trackingToken);
    }
    window.sessionStorage?.setItem(sessionKey(context, 'last_wr_token'), trackingToken);
  } catch {
    // Ignore sessionStorage errors
  }
}

export function getWaiterTrackingToken(requestId = '', context = getTableContext()) {
  try {
    if (requestId) {
      const byId = window.sessionStorage?.getItem(`${STORAGE_PREFIX}:wr_token:${requestId}`);
      if (byId) return byId;
    }
    return window.sessionStorage?.getItem(sessionKey(context, 'last_wr_token')) || '';
  } catch {
    return '';
  }
}

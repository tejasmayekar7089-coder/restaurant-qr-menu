import { DEFAULT_RESTAURANT } from '../data/menu.js';
import { ROUTES, buildRouteUrl } from '../router.js';
import {
  ApiError,
  apiRequest,
  clearStoredAdminSession,
  readStoredAdminSession,
  writeStoredAdminSession,
} from '../services/api.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 6;

function sanitizeSlug(value, fallback = DEFAULT_RESTAURANT.slug) {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return cleaned || fallback;
}

export function formatRestaurantName(slug) {
  const session = readStoredAdminSession();
  if (session?.admin?.restaurant_slug === slug && session.admin.restaurant_name) {
    return session.admin.restaurant_name;
  }
  if (slug === DEFAULT_RESTAURANT.slug) return DEFAULT_RESTAURANT.name;
  return String(slug || DEFAULT_RESTAURANT.slug)
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function getAdminSession() {
  const stored = readStoredAdminSession();
  if (!stored) return null;
  const { admin } = stored;
  return {
    id: admin.id,
    email: admin.email,
    displayName: admin.full_name || admin.email,
    role: admin.role || 'Restaurant Admin',
    restaurantId: admin.restaurant_slug || DEFAULT_RESTAURANT.slug,
    restaurantUuid: admin.restaurant_id || '',
    restaurantName: admin.restaurant_name || DEFAULT_RESTAURANT.name,
  };
}

export async function loginAdmin({ email, password, restaurantId } = {}) {
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const rawPassword = typeof password === 'string' ? password : '';

  if (!EMAIL_REGEX.test(cleanEmail)) {
    return {
      ok: false,
      code: 'INVALID_EMAIL',
      reason: 'Please enter a valid work email address.',
    };
  }

  if (rawPassword.trim().length < MIN_PASSWORD_LENGTH || /^[•*]+$/.test(rawPassword.trim())) {
    return {
      ok: false,
      code: 'INVALID_PASSWORD',
      reason: `Please enter a password of at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  }

  const cleanRestaurant =
    typeof restaurantId === 'string' && restaurantId.trim()
      ? sanitizeSlug(restaurantId)
      : undefined;

  try {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: {
        email: cleanEmail,
        password: rawPassword,
        ...(cleanRestaurant ? { restaurant_slug: cleanRestaurant } : {}),
      },
    });

    writeStoredAdminSession({
      accessToken: data.access_token,
      expiresIn: data.expires_in,
      admin: data.admin,
    });

    return { ok: true, session: getAdminSession() };
  } catch (err) {
    return {
      ok: false,
      code: err?.code || 'LOGIN_FAILED',
      reason: err?.message || 'Sign in failed. Please check your credentials.',
    };
  }
}

export async function logoutAdmin() {
  try {
    await apiRequest('/api/auth/logout', { method: 'POST', auth: true });
  } catch {
    // Clear client session even if token already expired
  } finally {
    clearStoredAdminSession();
  }
}

export function redirectToAdminLogin({ expired = false } = {}) {
  clearStoredAdminSession();
  const params = new URLSearchParams(window.location.search);
  const reqResto = params.get('restaurant');
  const redirectUrl = buildRouteUrl(ROUTES.adminLogin, {
    ...(reqResto ? { restaurant: sanitizeSlug(reqResto) } : {}),
    ...(expired ? { expired: '1' } : {}),
    next: `${window.location.pathname}${window.location.search}`,
  });
  if (document.body) {
    document.body.hidden = true;
  }
  window.location.replace(redirectUrl);
}

export function handleAdminApiError(err) {
  if (err instanceof ApiError && err.status === 401) {
    redirectToAdminLogin({ expired: true });
    return true;
  }
  return false;
}

export async function requireAdminAuth() {
  const localSession = getAdminSession();
  if (!localSession) {
    redirectToAdminLogin();
    return null;
  }

  try {
    const me = await apiRequest('/api/auth/me', { auth: true });
    const stored = readStoredAdminSession();
    if (stored) {
      writeStoredAdminSession({
        ...stored,
        admin: me,
      });
    }
    return getAdminSession();
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
      redirectToAdminLogin({ expired: err.status === 401 });
      return null;
    }
    // Surface network error cleanly inside active admin view rather than faking auth
    return localSession;
  }
}

export function applySidebarBadgeCounts({ activeOrdersCount, pendingWaiterCount }) {
  const ordersBadge = document.getElementById('nav-live-orders-count');
  const waiterBadge = document.getElementById('nav-waiter-requests-count');
  if (ordersBadge && activeOrdersCount !== undefined) {
    ordersBadge.textContent = String(activeOrdersCount);
  }
  if (waiterBadge && pendingWaiterCount !== undefined) {
    waiterBadge.textContent = String(pendingWaiterCount);
  }
}

export async function syncAdminSidebarBadges() {
  try {
    const dash = await apiRequest('/api/admin/dashboard', { auth: true });
    applySidebarBadgeCounts({
      activeOrdersCount: dash.active_orders_count,
      pendingWaiterCount: dash.pending_waiter_requests,
    });
    return dash;
  } catch (err) {
    handleAdminApiError(err);
    return null;
  }
}

export function initAdminShell(session) {
  if (!session) return;

  const brandName = document.getElementById('admin-brand-name');
  const userName = document.getElementById('admin-user-name');
  const userRole = document.getElementById('admin-user-role');
  const logoutBtn = document.getElementById('admin-logout-btn');

  if (brandName) {
    brandName.textContent = session.restaurantName || formatRestaurantName(session.restaurantId);
  }
  if (userName) {
    userName.textContent = session.displayName;
  }
  if (userRole) {
    userRole.textContent = `${session.role} · ${session.email}`;
  }

  document.querySelectorAll('a[href^="/admin/"]').forEach((anchor) => {
    const rawHref = anchor.getAttribute('href');
    if (!rawHref || rawHref.startsWith('/admin/login')) return;
    const url = new URL(rawHref, window.location.origin);
    url.searchParams.set('restaurant', session.restaurantId);
    anchor.setAttribute('href', `${url.pathname}${url.search}`);
  });

  document.querySelectorAll('a[href^="/menu/"]').forEach((anchor) => {
    const rawHref = anchor.getAttribute('href');
    if (!rawHref) return;
    const url = new URL(rawHref, window.location.origin);
    url.searchParams.set('restaurant', session.restaurantId);
    anchor.setAttribute('href', `${url.pathname}${url.search}`);
  });

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      await logoutAdmin();
      window.location.href = buildRouteUrl(ROUTES.adminLogin, {
        restaurant: session.restaurantId,
      });
    });
  }
}

export function initAdminLoginPage() {
  const form = document.getElementById('admin-login-form');
  if (!form) return;

  const emailInput = document.getElementById('admin-email');
  const pwInput = document.getElementById('admin-password');
  const toggleBtn = document.getElementById('toggle-pw');
  const restaurantInput = document.getElementById('admin-restaurant');
  const errorBox = document.getElementById('admin-login-error');
  const submitBtn = form.querySelector('button[type="submit"]');

  const subtitleEl = form.closest('div')?.querySelector('p');
  if (subtitleEl) {
    subtitleEl.textContent = 'Sign in with your restaurant administrator account';
  }

  const params = new URLSearchParams(window.location.search);
  const urlRestaurant = params.get('restaurant');
  if (restaurantInput && urlRestaurant) {
    restaurantInput.value = sanitizeSlug(urlRestaurant);
  }

  if (params.get('expired') === '1' && errorBox) {
    errorBox.hidden = false;
    errorBox.textContent = 'Your admin session expired. Please sign in again.';
  }

  if (toggleBtn && pwInput) {
    toggleBtn.addEventListener('click', () => {
      const isPw = pwInput.type === 'password';
      pwInput.type = isPw ? 'text' : 'password';
      const icon = toggleBtn.querySelector('span');
      if (icon) icon.textContent = isPw ? 'visibility_off' : 'visibility';
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (errorBox) errorBox.hidden = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.setAttribute('aria-disabled', 'true');
    }

    const result = await loginAdmin({
      email: emailInput?.value || '',
      password: pwInput?.value || '',
      restaurantId: restaurantInput?.value || urlRestaurant || '',
    });

    if (!result.ok) {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.removeAttribute('aria-disabled');
      }
      if (errorBox) {
        errorBox.hidden = false;
        errorBox.textContent = result.reason || 'Sign in failed.';
      }
      return;
    }

    const nextParam = params.get('next');
    const safeNext =
      nextParam && nextParam.startsWith('/admin/') && !nextParam.startsWith('/admin/login')
        ? nextParam
        : ROUTES.adminDashboard;

    const targetUrl = new URL(safeNext, window.location.origin);
    targetUrl.searchParams.set('restaurant', result.session.restaurantId);
    window.location.href = `${targetUrl.pathname}${targetUrl.search}`;
  });
}

const ADMIN_SESSION_KEY = 'kesar_qr_v1:admin_jwt_session';

export function getApiBaseUrl() {
  const envBase =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).trim().replace(/\/$/, '')
      : '';
  return envBase;
}

export class ApiError extends Error {
  constructor(message, { status = 500, code = 'API_ERROR', details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredAdminToken() {
  try {
    const raw = window.sessionStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    return typeof parsed?.accessToken === 'string' ? parsed.accessToken : '';
  } catch {
    return '';
  }
}

export function readStoredAdminSession() {
  try {
    const raw = window.sessionStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.accessToken || !parsed.admin) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeStoredAdminSession(sessionPayload) {
  try {
    window.sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(sessionPayload));
    return true;
  } catch {
    return false;
  }
}

export function clearStoredAdminSession() {
  try {
    window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export async function apiRequest(
  path,
  {
    method = 'GET',
    body = undefined,
    headers = {},
    auth = false,
    timeoutMs = 12000,
  } = {}
) {
  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;

  const reqHeaders = { ...headers };
  if (body !== undefined && !reqHeaders['Content-Type']) {
    reqHeaders['Content-Type'] = 'application/json';
  }
  if (auth) {
    const token = getStoredAdminToken();
    if (!token) {
      throw new ApiError('Your admin session has expired. Please sign in.', {
        status: 401,
        code: 'UNAUTHORIZED',
      });
    }
    reqHeaders.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetch(url, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new ApiError('Request timed out. Please check your connection and try again.', {
        status: 408,
        code: 'TIMEOUT',
      });
    }
    throw new ApiError('Unable to reach server. Please try again in a moment.', {
      status: 0,
      code: 'NETWORK_ERROR',
    });
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      (typeof data?.detail === 'string' && data.detail) ||
      (Array.isArray(data?.detail) && data.detail[0]?.msg) ||
      `Request failed (${response.status})`;
    const code = typeof data?.code === 'string' ? data.code : `HTTP_${response.status}`;

    if (auth && response.status === 401) {
      clearStoredAdminSession();
    }

    throw new ApiError(message, { status: response.status, code, details: data });
  }

  return data;
}

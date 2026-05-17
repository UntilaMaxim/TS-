const API = import.meta.env.VITE_API_URL || "http://localhost:4000";
const STORAGE_KEY = "tsbase_auth";

function decodeToken(token) {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function normalizeAuth(raw) {
  if (!raw?.token) return null;

  const decoded = decodeToken(raw.token) || {};
  return {
    token: raw.token,
    user: raw.user || {
      id: decoded.adminId,
      username: decoded.username,
      role: decoded.role
    }
  };
}

export function getAuth() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return normalizeAuth(JSON.parse(raw));
    }

    const legacyToken = localStorage.getItem("token");
    if (legacyToken) {
      return normalizeAuth({ token: legacyToken });
    }
  } catch {
    return null;
  }

  return null;
}

export function getToken() {
  return getAuth()?.token || null;
}

export function setAuth(auth) {
  const normalized = normalizeAuth(auth);
  if (!normalized) return;

  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  localStorage.setItem("token", normalized.token);
}

export function clearAuth() {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem("token");
}

export async function apiPost(path, body, auth = false) {
  const headers = { "Content-Type": "application/json" };
  if (auth) headers.Authorization = `Bearer ${getToken()}`;

  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Eroare");
  return data;
}

export async function apiGet(path, auth = false) {
  const headers = {};
  if (auth) headers.Authorization = `Bearer ${getToken()}`;

  const res = await fetch(`${API}${path}`, { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Eroare");
  return data;
}

export async function apiPatch(path, body, auth = false) {
  const headers = { "Content-Type": "application/json" };
  if (auth) headers.Authorization = `Bearer ${getToken()}`;

  const res = await fetch(`${API}${path}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(body)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Eroare");
  return data;
}

export async function apiDelete(path, auth = false) {
  const headers = {};
  if (auth) headers.Authorization = `Bearer ${getToken()}`;

  const res = await fetch(`${API}${path}`, { method: "DELETE", headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Eroare");
  return data;
}

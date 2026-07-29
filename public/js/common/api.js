/**
 * common/api.js
 * Thin wrapper around fetch() for talking to the AI-Splitwise REST API.
 * Exposes window.AISplitwise.api = { get, post, put, patch, del }
 * Automatically attaches the auth token (see common/auth.js) and
 * normalises errors so callers can just do: catch (err) { toast.error(err.message) }
 */
(function () {
  const BASE_URL = '/api';

  async function request(method, endpoint, data) {
    const headers = { 'Content-Type': 'application/json' };
    const token = window.AISplitwise && window.AISplitwise.auth
      ? window.AISplitwise.auth.getToken()
      : null;
    if (token) headers['Authorization'] = 'Bearer ' + token;

    const opts = { method, headers };
    if (data !== undefined) opts.body = JSON.stringify(data);

    let res;
    try {
      res = await fetch(BASE_URL + endpoint, opts);
    } catch (networkErr) {
      throw new Error('Network error — check your connection and try again.');
    }

    // Session expired / not authenticated
    if (res.status === 401 && window.AISplitwise && window.AISplitwise.auth) {
      window.AISplitwise.auth.logout();
      throw new Error('Your session expired. Please log in again.');
    }

    let payload = null;
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try { payload = await res.json(); } catch (e) { payload = null; }
    }

    if (!res.ok) {
      const message = (payload && (payload.message || payload.error)) || `Request failed (${res.status})`;
      throw new Error(message);
    }

    return payload;
  }

  /** For multipart uploads (e.g. receipt images) where we can't send JSON. */
  async function upload(endpoint, formData) {
    const headers = {};
    const token = window.AISplitwise && window.AISplitwise.auth
      ? window.AISplitwise.auth.getToken()
      : null;
    if (token) headers['Authorization'] = 'Bearer ' + token;

    let res;
    try {
      res = await fetch(BASE_URL + endpoint, { method: 'POST', headers, body: formData });
    } catch (networkErr) {
      throw new Error('Network error — check your connection and try again.');
    }
    let payload = null;
    try { payload = await res.json(); } catch (e) { /* no body */ }
    if (!res.ok) {
      const message = (payload && payload.message) || `Upload failed (${res.status})`;
      throw new Error(message);
    }
    return payload;
  }

  window.AISplitwise = window.AISplitwise || {};
  window.AISplitwise.api = {
    get: (endpoint) => request('GET', endpoint),
    post: (endpoint, data) => request('POST', endpoint, data),
    put: (endpoint, data) => request('PUT', endpoint, data),
    patch: (endpoint, data) => request('PATCH', endpoint, data),
    del: (endpoint) => request('DELETE', endpoint),
    upload,
  };
})();

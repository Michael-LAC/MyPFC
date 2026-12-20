import { SCOPES } from './config.js?v=20261218c';

const SESSION_STORAGE_KEY = 'mypfc_auth_session_v1';
const LAST_EMAIL_STORAGE_KEY = 'mypfc_last_auth_email_v1';

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function saveAuthSession(accessToken, expiresInSec, user) {
  try {
    const ttlMs = Math.max(60, (Number(expiresInSec) || 3500) - 60) * 1000;
    const payload = {
      accessToken,
      expiresAt: Date.now() + ttlMs,
      user
    };
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    if (user && user.email) {
      localStorage.setItem(LAST_EMAIL_STORAGE_KEY, user.email);
    }
  } catch (_) {}
}

export function loadAuthSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.accessToken || !parsed.user || !parsed.expiresAt) {
      return null;
    }
    if (Date.now() >= Number(parsed.expiresAt)) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch (_) {
    return null;
  }
}

export function clearAuthSession(clearHint = false) {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    if (clearHint) {
      localStorage.removeItem(LAST_EMAIL_STORAGE_KEY);
    }
  } catch (_) {}
}

export function getLastAuthEmail() {
  try {
    return localStorage.getItem(LAST_EMAIL_STORAGE_KEY) || '';
  } catch (_) {
    return '';
  }
}

export function requestGoogleToken(clientId, onSuccess, onError, options = {}) {
  if (!clientId) {
    onError('Authentication is not configured.');
    return;
  }

  if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
    onError('Google Sign-In library is unavailable. Ensure this site is served over HTTPS.');
    return;
  }

  const hint = options.hint !== undefined ? options.hint : getLastAuthEmail();
  const prompt = options.prompt !== undefined ? options.prompt : (hint ? '' : 'select_account');

  try {
    const config = {
      client_id: clientId,
      scope: SCOPES,
      prompt,
      callback: (tokenResponse) => {
        if (tokenResponse.error) {
          onError('Google Sign-In failed: ' + (tokenResponse.error_description || tokenResponse.error));
          return;
        }
        onSuccess(tokenResponse.access_token, Number(tokenResponse.expires_in) || 3500);
      },
      error_callback: (err) => {
        const msg = err && err.type ? err.type : 'popup_closed';
        if (options.silent) {
          onError(msg);
          return;
        }
        if (msg === 'popup_closed') {
          onError('Sign-in window was closed before completing.');
        } else {
          onError('Google Sign-In error: ' + msg);
        }
      }
    };
    if (hint) config.hint = hint;

    const tokenClient = window.google.accounts.oauth2.initTokenClient(config);
    tokenClient.requestAccessToken({ prompt });
  } catch (err) {
    onError('Unable to start Google Sign-In: ' + (err.message || String(err)));
  }
}

export async function verifyAuthorizedUser(token, authorizedUsersOrHash) {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: 'Bearer ' + token }
  });
  if (!res.ok) throw new Error('Could not verify Google account.');

  const profile = await res.json();
  const email = String(profile.email || '').trim().toLowerCase();
  const hash = await sha256Hex(email);

  const users = Array.isArray(authorizedUsersOrHash)
    ? authorizedUsersOrHash
    : [{ emailHash: authorizedUsersOrHash, role: 'owner', defaultArea: 'finances', displayName: '' }];

  const matched = users.find((u) => u.emailHash === hash);

  if (!profile.email_verified || !matched) {
    revokeGoogleToken(token);
    throw new Error('Access denied. This app is restricted to authorized Google accounts.');
  }

  return {
    email,
    role: matched.role || 'owner',
    defaultArea: matched.defaultArea || (matched.role === 'vacation' ? 'vacation' : 'finances'),
    displayName: matched.displayName || profile.given_name || email
  };
}

export function revokeGoogleToken(token) {
  if (token && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token, () => {});
    } catch (_) {}
  }
}

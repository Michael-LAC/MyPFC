import { SCOPES } from './config.js?v=20261205a';

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function requestGoogleToken(clientId, onSuccess, onError) {
  if (!clientId) {
    onError('Authentication is not configured.');
    return;
  }

  if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
    onError('Google Sign-In library is unavailable. Ensure this site is served over HTTPS.');
    return;
  }

  try {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES,
      prompt: 'select_account',
      callback: (tokenResponse) => {
        if (tokenResponse.error) {
          onError('Google Sign-In failed: ' + (tokenResponse.error_description || tokenResponse.error));
          return;
        }
        onSuccess(tokenResponse.access_token);
      }
    });
    tokenClient.requestAccessToken();
  } catch (err) {
    onError('Unable to start Google Sign-In: ' + (err.message || String(err)));
  }
}

export async function verifyAuthorizedUser(token, allowedEmailHash) {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: 'Bearer ' + token }
  });
  if (!res.ok) throw new Error('Could not verify Google account.');

  const profile = await res.json();
  const email = String(profile.email || '').trim().toLowerCase();
  const hash = await sha256Hex(email);

  if (!profile.email_verified || hash !== allowedEmailHash) {
    revokeGoogleToken(token);
    throw new Error('Access denied. This console is restricted to a single authorized Google account.');
  }

  return email;
}

export function revokeGoogleToken(token) {
  if (token && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token, () => {});
    } catch (_) {}
  }
}

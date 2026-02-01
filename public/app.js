const authOut = document.getElementById('authOut');
const stimOut = document.getElementById('stimOut');

const pretty = (x) => JSON.stringify(x, null, 2);

async function api(path, options = {}) {
  const r = await fetch(path, {
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data };
}

// Login using env vars (no body)
document.getElementById('loginEnvBtn').addEventListener('click', async () => {
  authOut.textContent = 'Logging in using .env...';
  const res = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({}) });
  authOut.textContent = pretty(res);
});

// Login using form fields
document.getElementById('loginBtn').addEventListener('click', async () => {
  authOut.textContent = 'Logging in...';
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  const res = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  authOut.textContent = pretty(res);
});

document.getElementById('setTokenBtn').addEventListener('click', async () => {
  authOut.textContent = 'Saving token...';
  const token = document.getElementById('token').value.trim();
  const res = await api('/api/auth/set-token', { method: 'POST', body: JSON.stringify({ token }) });
  authOut.textContent = pretty(res);
});

document.getElementById('meBtn').addEventListener('click', async () => {
  authOut.textContent = 'Validating token...';
  const res = await api('/api/auth/me', { method: 'GET', headers: {} });
  authOut.textContent = pretty(res);
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  const res = await api('/api/auth/logout', { method: 'POST' });
  authOut.textContent = pretty(res);
  stimOut.textContent = '';
});

for (const btn of document.querySelectorAll('button.stim')) {
  btn.addEventListener('click', async () => {
    const stimulusType = btn.dataset.type;
    const stimulusValue = parseInt(document.getElementById('level').value, 10);
    const reason = document.getElementById('reason').value.trim();

    stimOut.textContent = `Sending ${stimulusType}...`;
    const res = await api('/api/stimulus/send', {
      method: 'POST',
      body: JSON.stringify({ stimulusType, stimulusValue, reason })
    });
    stimOut.textContent = pretty(res);
  });
}

// app/renderer/app.js

// Whitelisted routes (add new pages here)
const ROUTES = new Set([
  'dashboard',
  'products',
  'suppliers',
  'purchases',
  'sales',
  'returns',
  'reports',
  'settings'
]);

const DEFAULT_ROUTE = 'sales';
let currentModule = null;       // currently loaded page module
let navLinks = null;            // cached <a> elements for active state
let navToken = 0;               // to avoid race conditions on fast navs

// Minimal, stable input focus handling
function initializeFocusHandling() {
  document.addEventListener('focusin', (e) => {
    if (e.target && e.target.matches('input, textarea')) {
      e.target.style.caretColor = '#2c3e50';
      if (e.target.style && typeof e.target.style.setProperty === 'function') {
        e.target.style.setProperty('-webkit-text-fill-color', '#2c3e50');
      }
    }
  });
}

// Initial boot after DOM is ready
window.addEventListener('DOMContentLoaded', () => {
  navLinks = Array.from(document.querySelectorAll('header nav a[href^="#/"]'));
  initializeFocusHandling(); // Initialize focus handling
  // Global toast + alert shim
  try {
    if (!document.getElementById('app-toast')) {
      const t = document.createElement('div');
      t.id = 'app-toast';
      t.style.position = 'fixed';
      t.style.right = '16px';
      t.style.bottom = '16px';
      t.style.display = 'flex';
      t.style.flexDirection = 'column';
      t.style.gap = '8px';
      t.style.zIndex = '99999';
      t.style.pointerEvents = 'none';
      document.body.appendChild(t);
    }
    window.showToast = (message, type = 'info') => {
      const wrap = document.getElementById('app-toast');
      if (!wrap) return console.log(message);
      const el = document.createElement('div');
      el.textContent = String(message);
      el.style.background = type === 'error' ? '#e74c3c' : (type === 'success' ? '#27ae60' : '#f39c12');
      el.style.color = '#fff';
      el.style.padding = '10px 12px';
      el.style.borderRadius = '6px';
      el.style.boxShadow = '0 6px 18px rgba(0,0,0,.15)';
      el.style.fontSize = '13px';
      el.style.pointerEvents = 'auto';
      wrap.appendChild(el);
      setTimeout(() => { try { wrap.removeChild(el); } catch {} }, 2500);
    };
    // Replace blocking alert with toast
    const nativeAlert = window.alert;
    window.alert = (msg) => { try { window.showToast(String(msg), 'warn'); } catch { nativeAlert(msg); } };
  } catch {}
  navigate(getHashRoute());
});

// React to URL hash changes
window.addEventListener('hashchange', () => {
  navigate(getHashRoute());
});

function getHashRoute() {
  const raw = (location.hash || '').replace(/^#\/?/, '').trim();
  return ROUTES.has(raw) ? raw : DEFAULT_ROUTE;
}

async function navigate(route) {
  const el = document.getElementById('app');
  const myToken = ++navToken; // captures order of requests

  // call destroy() on previous page if it exists
  try {
    if (currentModule && typeof currentModule.destroy === 'function') {
      await currentModule.destroy(); // allow async cleanup (timers/listeners)
    }
  } catch (err) {
    // non-fatal; continue
    console.warn('[router] destroy() error:', err);
  }

  // UI: loading state
  el.innerHTML = `
    <div class="card">
      <p>Loading <strong>${route}</strong>…</p>
    </div>
  `;
  setActiveNav(route);
  window.scrollTo({ top: 0, behavior: 'instant' });

  try {
    const mod = await import(`./pages/${route}.js`);
    // if user navigated again while we were loading, abort render
    if (myToken !== navToken) return;

    el.innerHTML = '';
    currentModule = mod;

    if (typeof mod.render !== 'function') {
      throw new Error(`Page '${route}' has no exported render()`);
    }
    
    await mod.render(el);
    document.title = `Medical Store POS – ${capitalize(route)}`;
    
  } catch (e) {
    if (myToken !== navToken) return; // a newer nav took over
    console.error('[router] load error:', e);
    currentModule = null;
    el.innerHTML = `
      <div class="card">
        <h2>Not Found</h2>
        <p>Page '<strong>${escapeHtml(route)}</strong>' not found or failed to load.</p>
        <p class="small">Details: ${escapeHtml(e.message || String(e))}</p>
      </div>
    `;
    document.title = 'Medical Store POS – Not Found';
  }
}

function setActiveNav(route) {
  if (!navLinks) return;
  for (const a of navLinks) {
    const r = a.getAttribute('href').replace(/^#\//, '');
    if (r === route) a.classList.add('active');
    else a.classList.remove('active');
  }
}

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function escapeHtml(s = '') {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

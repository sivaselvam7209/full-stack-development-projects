/**
 * logincheck.js
 * =============
 * Booking authentication guard for the iCruise frontend.
 *
 * Public API
 * ----------
 *   isLoggedIn()           → Promise<boolean>
 *   requireLogin(cb)       → shows full-page overlay if not logged in; calls cb() on success
 *   clearSessionCache()    → call on logout to reset local cache
 *
 * How it works
 * ------------
 * 1. When the user clicks "Proceed", the booking page calls requireLogin(onSuccess).
 * 2. If already authenticated (session-check endpoint returns active), onSuccess() runs immediately.
 * 3. If NOT authenticated, a full-screen overlay slides in covering the page.
 *    The overlay contains a real login / signup form — it looks like a page, not a popup.
 * 4. After a successful login, the overlay fades out and onSuccess() is called so the
 *    booking flow resumes exactly where it paused.
 *
 * The overlay is injected once into <body> and reused for every subsequent requireLogin call.
 */

// ────────────────────────────────────────────────────────────────────────────
// Constants
// ────────────────────────────────────────────────────────────────────────────
const SESSION_CHECK_URL = "/api/auth/session-check";
const LOGIN_URL         = "/api/auth/login";
const SIGNUP_URL        = "/api/auth/register";
const GOOGLE_AUTH_URL   = "/api/auth/google";

// How long to cache a "logged in" result (ms) — avoids hammering session-check
// on every UI action. Set to 0 to always re-validate.
const SESSION_CACHE_TTL_MS = 15_000; // 15 seconds

// ────────────────────────────────────────────────────────────────────────────
// Session cache
// ────────────────────────────────────────────────────────────────────────────
let _sessionCache = { status: null, ts: 0 }; // { status: true|false, ts: epoch }

/** Reset the session cache — call this after logout. */
export function clearSessionCache() {
  _sessionCache = { status: null, ts: 0 };
}

/**
 * Check whether the current user has an active session.
 * Results are cached for SESSION_CACHE_TTL_MS milliseconds.
 * @returns {Promise<boolean>}
 */
export async function isLoggedIn() {
  const now = Date.now();
  if (_sessionCache.status !== null && now - _sessionCache.ts < SESSION_CACHE_TTL_MS) {
    return _sessionCache.status;
  }

  try {
    const res = await fetch(SESSION_CHECK_URL, {
      method: "GET",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    });
    const data = await res.json().catch(() => ({}));
    const active = res.ok && (data.status === "active" || data.active === true);
    _sessionCache = { status: active, ts: Date.now() };
    return active;
  } catch {
    _sessionCache = { status: false, ts: Date.now() };
    return false;
  }
}

// ────────────────────────────────────────────────────────────────────────────
// Full-page overlay — build once, reuse
// ────────────────────────────────────────────────────────────────────────────

const OVERLAY_ID = "__icruise_auth_overlay";

/**
 * Ensure the auth overlay DOM is present. Creates it if it doesn't exist yet.
 * @returns {HTMLElement} overlay root element
 */
function _ensureOverlay() {
  let overlay = document.getElementById(OVERLAY_ID);
  if (overlay) return overlay;

  // ── Styles ──────────────────────────────────────────────────────────────
  const style = document.createElement("style");
  style.textContent = `
    #${OVERLAY_ID} {
      position: fixed;
      inset: 0;
      z-index: 99999;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(10, 18, 40, 0.97);
      backdrop-filter: blur(6px);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.25s ease;
      font-family: 'Segoe UI', Arial, sans-serif;
    }
    #${OVERLAY_ID}.visible {
      opacity: 1;
      pointer-events: all;
    }
    #${OVERLAY_ID} .ica-card {
      background: #fff;
      border-radius: 16px;
      box-shadow: 0 24px 60px rgba(0,0,0,0.45);
      width: min(440px, 92vw);
      overflow: hidden;
      animation: ica-slidein 0.3s ease both;
    }
    @keyframes ica-slidein {
      from { transform: translateY(32px); opacity: 0; }
      to   { transform: translateY(0);    opacity: 1; }
    }
    #${OVERLAY_ID} .ica-header {
      background: linear-gradient(135deg, #0a1228 0%, #1a3a6e 100%);
      color: #fff;
      padding: 28px 32px 20px;
      position: relative;
    }
    #${OVERLAY_ID} .ica-header h2 {
      margin: 0 0 4px;
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.3px;
    }
    #${OVERLAY_ID} .ica-header p {
      margin: 0;
      font-size: 13px;
      opacity: 0.75;
    }
    #${OVERLAY_ID} .ica-close {
      position: absolute;
      top: 16px; right: 16px;
      background: rgba(255,255,255,0.15);
      border: none;
      border-radius: 50%;
      width: 32px; height: 32px;
      cursor: pointer;
      color: #fff;
      font-size: 18px;
      line-height: 32px;
      text-align: center;
      transition: background 0.15s;
    }
    #${OVERLAY_ID} .ica-close:hover { background: rgba(255,255,255,0.3); }
    #${OVERLAY_ID} .ica-tabs {
      display: flex;
      border-bottom: 1px solid #e8edf5;
      background: #f7f9fc;
    }
    #${OVERLAY_ID} .ica-tab {
      flex: 1;
      padding: 13px;
      border: none;
      background: none;
      font-size: 14px;
      font-weight: 600;
      color: #6b7a99;
      cursor: pointer;
      border-bottom: 3px solid transparent;
      transition: color 0.15s, border-color 0.15s;
    }
    #${OVERLAY_ID} .ica-tab.active {
      color: #1a3a6e;
      border-bottom-color: #1a3a6e;
      background: #fff;
    }
    #${OVERLAY_ID} .ica-body {
      padding: 28px 32px;
    }
    #${OVERLAY_ID} .ica-pane { display: none; }
    #${OVERLAY_ID} .ica-pane.active { display: block; }
    #${OVERLAY_ID} .ica-field {
      margin-bottom: 16px;
    }
    #${OVERLAY_ID} .ica-field label {
      display: block;
      font-size: 12px;
      font-weight: 600;
      color: #374151;
      margin-bottom: 5px;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }
    #${OVERLAY_ID} .ica-field input {
      width: 100%;
      box-sizing: border-box;
      padding: 10px 13px;
      border: 1.5px solid #d1d9e6;
      border-radius: 8px;
      font-size: 14px;
      color: #111;
      outline: none;
      transition: border-color 0.15s, box-shadow 0.15s;
    }
    #${OVERLAY_ID} .ica-field input:focus {
      border-color: #1a3a6e;
      box-shadow: 0 0 0 3px rgba(26,58,110,0.1);
    }
    #${OVERLAY_ID} .ica-btn-primary {
      width: 100%;
      padding: 12px;
      background: linear-gradient(135deg, #1a3a6e, #2563eb);
      color: #fff;
      border: none;
      border-radius: 8px;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
      transition: opacity 0.15s, transform 0.1s;
      margin-top: 4px;
    }
    #${OVERLAY_ID} .ica-btn-primary:hover  { opacity: 0.92; }
    #${OVERLAY_ID} .ica-btn-primary:active { transform: scale(0.98); }
    #${OVERLAY_ID} .ica-btn-primary:disabled {
      opacity: 0.6; cursor: not-allowed;
    }
    #${OVERLAY_ID} .ica-btn-google {
      width: 100%;
      padding: 11px;
      background: #fff;
      color: #374151;
      border: 1.5px solid #d1d9e6;
      border-radius: 8px;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      margin-bottom: 16px;
      transition: background 0.15s;
    }
    #${OVERLAY_ID} .ica-btn-google:hover { background: #f3f4f6; }
    #${OVERLAY_ID} .ica-divider {
      text-align: center;
      color: #9ca3af;
      font-size: 12px;
      margin: 14px 0;
      position: relative;
    }
    #${OVERLAY_ID} .ica-divider::before,
    #${OVERLAY_ID} .ica-divider::after {
      content: "";
      position: absolute;
      top: 50%;
      width: 40%;
      height: 1px;
      background: #e5e7eb;
    }
    #${OVERLAY_ID} .ica-divider::before { left: 0; }
    #${OVERLAY_ID} .ica-divider::after  { right: 0; }
    #${OVERLAY_ID} .ica-error {
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #dc2626;
      border-radius: 7px;
      padding: 9px 12px;
      font-size: 13px;
      margin-bottom: 14px;
      display: none;
    }
    #${OVERLAY_ID} .ica-error.show { display: block; }
    #${OVERLAY_ID} .ica-success {
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
      color: #16a34a;
      border-radius: 7px;
      padding: 9px 12px;
      font-size: 13px;
      margin-bottom: 14px;
      display: none;
    }
    #${OVERLAY_ID} .ica-success.show { display: block; }
    #${OVERLAY_ID} .ica-footer-text {
      text-align: center;
      font-size: 12px;
      color: #9ca3af;
      margin-top: 16px;
    }
  `;
  document.head.appendChild(style);

  // ── HTML skeleton ────────────────────────────────────────────────────────
  overlay = document.createElement("div");
  overlay.id = OVERLAY_ID;
  overlay.innerHTML = `
    <div class="ica-card" role="dialog" aria-modal="true" aria-label="Login required">
      <div class="ica-header">
        <h2>Sign in to continue</h2>
        <p>Login or create a free account to complete your booking</p>
        <button class="ica-close" aria-label="Close" id="${OVERLAY_ID}_close">&#x2715;</button>
      </div>

      <div class="ica-tabs">
        <button class="ica-tab active" data-tab="login">Sign In</button>
        <button class="ica-tab"        data-tab="signup">Create Account</button>
      </div>

      <div class="ica-body">

        <!-- LOGIN PANE -->
        <div class="ica-pane active" id="${OVERLAY_ID}_pane_login">
          <button class="ica-btn-google" id="${OVERLAY_ID}_google_login">
            <svg width="18" height="18" viewBox="0 0 18 18">
              <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"/>
              <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"/>
              <path fill="#FBBC05" d="M3.964 10.707A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.707V4.961H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.039l3.007-2.332z"/>
              <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.961L3.964 7.293C4.672 5.163 6.656 3.58 9 3.58z"/>
            </svg>
            Continue with Google
          </button>
          <div class="ica-divider">or</div>
          <div class="ica-error"  id="${OVERLAY_ID}_login_error"></div>
          <div class="ica-success" id="${OVERLAY_ID}_login_success"></div>
          <div class="ica-field">
            <label for="${OVERLAY_ID}_login_email">Email</label>
            <input type="email" id="${OVERLAY_ID}_login_email" placeholder="you@example.com" autocomplete="email">
          </div>
          <div class="ica-field">
            <label for="${OVERLAY_ID}_login_pwd">Password</label>
            <input type="password" id="${OVERLAY_ID}_login_pwd" placeholder="&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;" autocomplete="current-password">
          </div>
          <button class="ica-btn-primary" id="${OVERLAY_ID}_login_btn">Sign In &amp; Continue</button>
          <p class="ica-footer-text">By continuing, you agree to iCruise's Terms of Service.</p>
        </div>

        <!-- SIGNUP PANE -->
        <div class="ica-pane" id="${OVERLAY_ID}_pane_signup">
          <button class="ica-btn-google" id="${OVERLAY_ID}_google_signup">
            <svg width="18" height="18" viewBox="0 0 18 18">
              <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"/>
              <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"/>
              <path fill="#FBBC05" d="M3.964 10.707A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.707V4.961H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.039l3.007-2.332z"/>
              <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.961L3.964 7.293C4.672 5.163 6.656 3.58 9 3.58z"/>
            </svg>
            Sign up with Google
          </button>
          <div class="ica-divider">or</div>
          <div class="ica-error"  id="${OVERLAY_ID}_signup_error"></div>
          <div class="ica-success" id="${OVERLAY_ID}_signup_success"></div>
          <div class="ica-field">
            <label for="${OVERLAY_ID}_signup_name">Full Name</label>
            <input type="text" id="${OVERLAY_ID}_signup_name" placeholder="Ahmed Hassan" autocomplete="name">
          </div>
          <div class="ica-field">
            <label for="${OVERLAY_ID}_signup_email">Email</label>
            <input type="email" id="${OVERLAY_ID}_signup_email" placeholder="you@example.com" autocomplete="email">
          </div>
          <div class="ica-field">
            <label for="${OVERLAY_ID}_signup_pwd">Password</label>
            <input type="password" id="${OVERLAY_ID}_signup_pwd" placeholder="Min 8 characters" autocomplete="new-password">
          </div>
          <button class="ica-btn-primary" id="${OVERLAY_ID}_signup_btn">Create Account &amp; Continue</button>
          <p class="ica-footer-text">Already have an account? <a href="#" id="${OVERLAY_ID}_goto_login" style="color:#1a3a6e">Sign in</a></p>
        </div>

      </div><!-- /.ica-body -->
    </div><!-- /.ica-card -->
  `;

  document.body.appendChild(overlay);
  _wireOverlayEvents(overlay);
  return overlay;
}

// ────────────────────────────────────────────────────────────────────────────
// Wire events (called once after DOM creation)
// ────────────────────────────────────────────────────────────────────────────
function _wireOverlayEvents(overlay) {
  const $ = (id) => document.getElementById(id);

  // Close button — just hides overlay; does NOT resume booking
  $(`${OVERLAY_ID}_close`).addEventListener("click", () => _hideOverlay());

  // Click outside card to close
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) _hideOverlay();
  });

  // Tab switching
  overlay.querySelectorAll(".ica-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      overlay.querySelectorAll(".ica-tab").forEach((b) => b.classList.remove("active"));
      overlay.querySelectorAll(".ica-pane").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      $(`${OVERLAY_ID}_pane_${btn.dataset.tab}`).classList.add("active");
    });
  });

  // "Sign in" link on signup pane
  $(`${OVERLAY_ID}_goto_login`).addEventListener("click", (e) => {
    e.preventDefault();
    overlay.querySelectorAll(".ica-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === "login");
    });
    overlay.querySelectorAll(".ica-pane").forEach((p) => {
      p.classList.toggle("active", p.id === `${OVERLAY_ID}_pane_login`);
    });
  });

  // Google auth
  [$(`${OVERLAY_ID}_google_login`), $(`${OVERLAY_ID}_google_signup`)].forEach((btn) => {
    btn.addEventListener("click", () => {
      window.location.href = GOOGLE_AUTH_URL;
    });
  });

  // Enter key submits
  $(`${OVERLAY_ID}_login_pwd`).addEventListener("keydown", (e) => {
    if (e.key === "Enter") $(`${OVERLAY_ID}_login_btn`).click();
  });
  $(`${OVERLAY_ID}_signup_pwd`).addEventListener("keydown", (e) => {
    if (e.key === "Enter") $(`${OVERLAY_ID}_signup_btn`).click();
  });
}

// ────────────────────────────────────────────────────────────────────────────
// Show / hide helpers
// ────────────────────────────────────────────────────────────────────────────
function _showOverlay() {
  const overlay = _ensureOverlay();
  requestAnimationFrame(() => overlay.classList.add("visible"));
  document.body.style.overflow = "hidden";
  setTimeout(() => {
    const first = overlay.querySelector("input[type='email']");
    if (first) first.focus();
  }, 300);
}

function _hideOverlay() {
  const overlay = document.getElementById(OVERLAY_ID);
  if (!overlay) return;
  overlay.classList.remove("visible");
  document.body.style.overflow = "";
}

function _setError(pane, msg) {
  const el = document.getElementById(`${OVERLAY_ID}_${pane}_error`);
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle("show", !!msg);
}

function _setSuccess(pane, msg) {
  const el = document.getElementById(`${OVERLAY_ID}_${pane}_success`);
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle("show", !!msg);
}

// ────────────────────────────────────────────────────────────────────────────
// Login action
// ────────────────────────────────────────────────────────────────────────────
function _attachLoginAction(onSuccess) {
  const btn = document.getElementById(`${OVERLAY_ID}_login_btn`);
  if (!btn) return;

  // Remove any old listener by cloning the button
  const fresh = btn.cloneNode(true);
  btn.parentNode.replaceChild(fresh, btn);

  fresh.addEventListener("click", async () => {
    const email = document.getElementById(`${OVERLAY_ID}_login_email`)?.value?.trim();
    const pwd   = document.getElementById(`${OVERLAY_ID}_login_pwd`)?.value;
    _setError("login", "");
    _setSuccess("login", "");

    if (!email || !pwd) {
      _setError("login", "Please enter your email and password.");
      return;
    }

    fresh.disabled = true;
    fresh.textContent = "Signing in...";

    try {
      const res = await fetch(LOGIN_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: pwd }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        _sessionCache = { status: true, ts: Date.now() };
        _setSuccess("login", "Signed in! Resuming your booking...");
        setTimeout(() => {
          _hideOverlay();
          onSuccess();
        }, 600);
      } else {
        const msg = data.detail || "Invalid email or password.";
        _setError("login", msg);
        fresh.disabled = false;
        fresh.textContent = "Sign In & Continue";
      }
    } catch {
      _setError("login", "Connection error. Please try again.");
      fresh.disabled = false;
      fresh.textContent = "Sign In & Continue";
    }
  });
}

// ────────────────────────────────────────────────────────────────────────────
// Signup action
// ────────────────────────────────────────────────────────────────────────────
function _attachSignupAction(onSuccess) {
  const btn = document.getElementById(`${OVERLAY_ID}_signup_btn`);
  if (!btn) return;

  const fresh = btn.cloneNode(true);
  btn.parentNode.replaceChild(fresh, btn);

  fresh.addEventListener("click", async () => {
    const name  = document.getElementById(`${OVERLAY_ID}_signup_name`)?.value?.trim();
    const email = document.getElementById(`${OVERLAY_ID}_signup_email`)?.value?.trim();
    const pwd   = document.getElementById(`${OVERLAY_ID}_signup_pwd`)?.value;
    _setError("signup", "");
    _setSuccess("signup", "");

    if (!name || !email || !pwd) {
      _setError("signup", "Please fill in all fields.");
      return;
    }
    if (pwd.length < 8) {
      _setError("signup", "Password must be at least 8 characters.");
      return;
    }

    fresh.disabled = true;
    fresh.textContent = "Creating account...";

    try {
      const res = await fetch(SIGNUP_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: name, email, password: pwd }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        // Attempt auto-login after registration
        const loginRes = await fetch(LOGIN_URL, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password: pwd }),
        });
        if (loginRes.ok) {
          _sessionCache = { status: true, ts: Date.now() };
          _setSuccess("signup", "Account created! Resuming your booking...");
          setTimeout(() => {
            _hideOverlay();
            onSuccess();
          }, 600);
        } else {
          _setSuccess("signup", "Account created! Please sign in to continue.");
          setTimeout(() => {
            document.getElementById(`${OVERLAY_ID}_pane_signup`)?.classList.remove("active");
            document.getElementById(`${OVERLAY_ID}_pane_login`)?.classList.add("active");
            document.querySelectorAll(`#${OVERLAY_ID} .ica-tab`).forEach((t) => {
              t.classList.toggle("active", t.dataset.tab === "login");
            });
            const emailInput = document.getElementById(`${OVERLAY_ID}_login_email`);
            if (emailInput) emailInput.value = email;
          }, 1000);
          fresh.disabled = false;
          fresh.textContent = "Create Account & Continue";
        }
      } else {
        const msg = data.detail || "Registration failed. Please try a different email.";
        _setError("signup", typeof msg === "string" ? msg : JSON.stringify(msg));
        fresh.disabled = false;
        fresh.textContent = "Create Account & Continue";
      }
    } catch {
      _setError("signup", "Connection error. Please try again.");
      fresh.disabled = false;
      fresh.textContent = "Create Account & Continue";
    }
  });
}

// ────────────────────────────────────────────────────────────────────────────
// Main public function
// ────────────────────────────────────────────────────────────────────────────

/**
 * Require the user to be authenticated before proceeding.
 *
 * If already logged in  -> calls onSuccess() immediately (no overlay shown).
 * If NOT logged in      -> shows the full-page login/signup overlay.
 *                         When the user authenticates, the overlay hides and
 *                         onSuccess() is called so the booking flow continues.
 *
 * Usage (on your "Proceed" button):
 *   import { requireLogin } from './logincheck.js';
 *
 *   proceedBtn.addEventListener('click', () => {
 *     requireLogin(() => {
 *       // user is now authenticated — open booking flow
 *       startBookingFlow();
 *     });
 *   });
 *
 * @param {() => void} onSuccess - callback to run after successful authentication
 */
export async function requireLogin(onSuccess) {
  const loggedIn = await isLoggedIn();

  if (loggedIn) {
    onSuccess();
    return;
  }

  // Build/show overlay
  _ensureOverlay();
  _setError("login", "");
  _setSuccess("login", "");
  _setError("signup", "");
  _setSuccess("signup", "");

  // Attach fresh action listeners with the current onSuccess callback
  _attachLoginAction(onSuccess);
  _attachSignupAction(onSuccess);

  _showOverlay();
}

// ────────────────────────────────────────────────────────────────────────────
// Optional: intercept 401 {"detail": "login_required"} responses globally.
// Uncomment the block below to auto-show the overlay whenever ANY fetch to
// a booking endpoint returns 401 (e.g. if the cookie expires mid-session).
// ────────────────────────────────────────────────────────────────────────────
/*
const _origFetch = window.fetch.bind(window);
window.fetch = async (...args) => {
  const res = await _origFetch(...args);
  if (res.status === 401) {
    const clone = res.clone();
    clone.json().then((data) => {
      if (data?.detail === "login_required") {
        clearSessionCache();
        requireLogin(() => window.location.reload());
      }
    }).catch(() => {});
  }
  return res;
};
*/

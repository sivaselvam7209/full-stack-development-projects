// Google / Microsoft send a sign-in back only to an https:// address (or
// localhost) — never to the test server's http://<IP>. There the login pages
// sign in with a code instead (components/DeviceSignInModal.jsx); localhost and
// an https site keep the normal Google / Microsoft page.
// VITE_OAUTH_CODE_SIGNIN=always | never overrides it (e.g. to try the code
// sign-in on localhost).
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]", "::1"];

export function usesCodeSignIn() {
  const mode = String(import.meta.env.VITE_OAUTH_CODE_SIGNIN || "auto").trim().toLowerCase();
  if (mode === "always") return true;
  if (mode === "never") return false;
  const { protocol, hostname } = window.location;
  return protocol !== "https:" && !LOCAL_HOSTS.includes(hostname);
}

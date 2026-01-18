const tabLogin = document.getElementById("tabLogin");
const tabRegister = document.getElementById("tabRegister");

const loginBox = document.getElementById("loginBox");
const registerBox = document.getElementById("registerBox");
const dashBox = document.getElementById("dashBox");

const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");

const loginMsg = document.getElementById("loginMsg");
const registerMsg = document.getElementById("registerMsg");

const who = document.getElementById("who");
const adminHint = document.getElementById("adminHint");
const logoutBtn = document.getElementById("logoutBtn");

function setTab(which) {
  if (which === "login") {
    tabLogin.classList.add("active");
    tabRegister.classList.remove("active");
    loginBox.classList.remove("hidden");
    registerBox.classList.add("hidden");
  } else {
    tabRegister.classList.add("active");
    tabLogin.classList.remove("active");
    registerBox.classList.remove("hidden");
    loginBox.classList.add("hidden");
  }
  loginMsg.textContent = "";
  registerMsg.textContent = "";
}

tabLogin.addEventListener("click", () => setTab("login"));
tabRegister.addEventListener("click", () => setTab("register"));

function saveToken(token) { localStorage.setItem("token", token); }
function getToken() { return localStorage.getItem("token"); }
function clearToken() { localStorage.removeItem("token"); }

function showDash(username, isAdmin) {
  who.textContent = username;
  dashBox.classList.remove("hidden");
  loginBox.classList.add("hidden");
  registerBox.classList.add("hidden");
  adminHint.classList.toggle("hidden", !isAdmin);
}

function showAuth() {
  dashBox.classList.add("hidden");
  setTab("login");
}

async function api(path, method, body) {
  const token = getToken();
  const res = await fetch(path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "Authorization": `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Erreur API");
  return data;
}

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginMsg.textContent = "";

  const username = document.getElementById("loginUser").value.trim();
  const password = document.getElementById("loginPass").value;

  try {
    const out = await api("/api/login", "POST", { username, password });
    saveToken(out.token);
    showDash(out.username, out.is_admin);
  } catch (err) {
    loginMsg.textContent = err.message;
  }
});

registerForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  registerMsg.textContent = "";

  const username = document.getElementById("regUser").value.trim();
  const password = document.getElementById("regPass").value;
  const invite = document.getElementById("regInvite").value.trim().toUpperCase();

  try {
    await api("/api/register", "POST", { username, password, invite });
    registerMsg.style.color = "#9ad19a";
    registerMsg.textContent = "Compte créé ! Tu peux te connecter.";
    setTab("login");
  } catch (err) {
    registerMsg.style.color = "#ff6b6b";
    registerMsg.textContent = err.message;
  }
});

logoutBtn.addEventListener("click", async () => {
  try { await api("/api/logout", "POST"); } catch {}
  clearToken();
  showAuth();
});

(async function restore() {
  const token = getToken();
  if (!token) return;
  try {
    const out = await api("/api/me", "GET");
    showDash(out.user.username, out.user.is_admin);
  } catch {
    clearToken();
    showAuth();
  }
})();

const promptEl = document.getElementById("prompt");
const askBtn = document.getElementById("askBtn");
const answerEl = document.getElementById("answer");
const msgEl = document.getElementById("msg");

function getToken() {
  return localStorage.getItem("token");
}

async function api(path, method, body) {
  const token = getToken();
  const res = await fetch(path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Erreur API");
  return data;
}

async function getMe() {
  return api("/api/me", "GET");
}

async function askLocalAI(prompt) {
  // /api/localai/ask est protégé -> faut être connecté
  return api("/api/localai/ask", "POST", { prompt });
}

async function ensureLoggedIn() {
  const token = getToken();
  if (!token) {
    msgEl.textContent = "Tu n'es pas connecté. Retour à la page login.";
    setTimeout(() => (location.href = "index.html"), 700);
    throw new Error("Not logged in");
  }
  const me = await getMe();
  return me.user; // { id, username, is_admin }
}

askBtn.addEventListener("click", async () => {
  msgEl.textContent = "";
  answerEl.textContent = "";

  const prompt = promptEl.value.trim();
  if (!prompt) return;

  askBtn.disabled = true;
  askBtn.textContent = "En cours...";

  try {
    await ensureLoggedIn();
    const out = await askLocalAI(prompt);
    answerEl.textContent = out.answer || "(pas de réponse)";
  } catch (e) {
    msgEl.textContent = e.message;
  } finally {
    askBtn.disabled = false;
    askBtn.textContent = "Demander";
  }
});

// Option: Enter pour envoyer
promptEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    askBtn.click();
  }
});

// Au chargement, check login
(async () => {
  try {
    await ensureLoggedIn();
  } catch {}
})();

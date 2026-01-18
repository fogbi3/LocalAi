async function api(path, method, body) {
  const res = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Erreur API");
  return data;
}

const token = document.getElementById("token");
const newPass = document.getElementById("newPass");
const confirmBtn = document.getElementById("confirmBtn");
const msg = document.getElementById("msg");

confirmBtn.addEventListener("click", async () => {
  msg.textContent = "";
  try {
    await api("/api/reset/confirm", "POST", {
      token: token.value.trim(),
      newPassword: newPass.value
    });
    msg.style.color = "#9ad19a";
    msg.textContent = "Mot de passe changé. Tu peux te reconnecter.";
  } catch (e) {
    msg.style.color = "#ff6b6b";
    msg.textContent = e.message;
  }
});

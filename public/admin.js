function getToken(){ return localStorage.getItem("token"); }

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

const invCount = document.getElementById("invCount");
const createInvBtn = document.getElementById("createInvBtn");
const createMsg = document.getElementById("createMsg");
const createdList = document.getElementById("createdList");

const resetUser = document.getElementById("resetUser");
const createResetBtn = document.getElementById("createResetBtn");
const resetMsg = document.getElementById("resetMsg");

const refreshBtn = document.getElementById("refreshBtn");
const invList = document.getElementById("invList");

createInvBtn.addEventListener("click", async () => {
  createMsg.textContent = "";
  createdList.textContent = "";
  try {
    const count = Number(invCount.value || 1);
    const out = await api("/api/admin/invites/create", "POST", { count });
    createMsg.style.color = "#9ad19a";
    createMsg.textContent = "Invitations créées :";
    createdList.textContent = out.created.join("\n");
  } catch (e) {
    createMsg.style.color = "#ff6b6b";
    createMsg.textContent = e.message;
  }
});

createResetBtn.addEventListener("click", async () => {
  resetMsg.textContent = "";
  try {
    const username = resetUser.value.trim();
    const out = await api("/api/admin/reset/create", "POST", { username });
    resetMsg.style.color = "#9ad19a";
    resetMsg.textContent = `Token: ${out.token} (expire: ${out.expires_at})`;
  } catch (e) {
    resetMsg.style.color = "#ff6b6b";
    resetMsg.textContent = e.message;
  }
});

refreshBtn.addEventListener("click", async () => {
  invList.textContent = "";
  try {
    const out = await api("/api/admin/invites", "GET");
    invList.textContent = out.invites.map(i => {
      const status = i.used_by ? `USED (user_id=${i.used_by}, at=${i.used_at})` : "UNUSED";
      return `${i.code}  |  ${status}  | created=${i.created_at}`;
    }).join("\n");
  } catch (e) {
    invList.textContent = e.message;
  }
});

// auto refresh
refreshBtn.click();

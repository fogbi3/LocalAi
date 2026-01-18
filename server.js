const express = require("express");
const path = require("path");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const sqlite3 = require("sqlite3").verbose();

const app = express();

// ===== CONFIG ADMIN =====
const ADMIN_USERNAME = "admin";
const ADMIN_PASSWORD = "admin123!"; // change-le après test

// ===== UTILS =====
function isValidInvite(code) {
  return /^inv-[A-Z0-9]{8}$/.test(code);
}
function makeToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString("hex");
}
function makeInvite() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let s = "inv-";
  for (let i = 0; i < 8; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

// ===== SQLITE HELPERS (promises) =====
const db = new sqlite3.Database("/var/data/app.db");

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ changes: this.changes, lastID: this.lastID });
    });
  });
}
function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}
function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

// ===== INIT DB =====
async function initDb() {
  await run(`PRAGMA journal_mode = WAL;`);

  await run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      pass_hash TEXT NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS invites (
      code TEXT PRIMARY KEY,
      used_by INTEGER,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS password_resets (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Seed invites si vide
  const c = await get(`SELECT COUNT(*) as c FROM invites`);
  if (c.c === 0) {
    for (const code of ["inv-1A2B3C4D", "inv-9Z8Y7X6W", "inv-ABC12345"]) {
      await run(`INSERT INTO invites(code) VALUES (?)`, [code]);
    }
    console.log("Invitations seed:", "inv-1A2B3C4D, inv-9Z8Y7X6W, inv-ABC12345");
  }

  // Créer admin si absent
  const admin = await get(`SELECT id FROM users WHERE username = ?`, [ADMIN_USERNAME]);
  if (!admin) {
    const hash = bcrypt.hashSync(ADMIN_PASSWORD, 12);
    await run(`INSERT INTO users(username, pass_hash, is_admin) VALUES (?, ?, 1)`, [
      ADMIN_USERNAME,
      hash
    ]);
    console.log(`Admin créé: ${ADMIN_USERNAME} / ${ADMIN_PASSWORD} (CHANGE LE MDP DANS server.js)`);
  }
}

// ===== MIDDLEWARE =====
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// ===== AUTH =====
async function getSessionUser(req) {
  const auth = req.headers.authorization || "";
  const m = auth.match(/^Bearer (.+)$/);
  if (!m) return null;

  const token = m[1];
  const row = await get(
    `
    SELECT s.token, u.id, u.username, u.is_admin
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `,
    [token]
  );

  return row || null;
}

function requireAuth() {
  return async (req, res, next) => {
    try {
      const user = await getSessionUser(req);
      if (!user) return res.status(401).json({ ok: false, error: "Non connecté." });
      req.user = user;
      next();
    } catch {
      res.status(500).json({ ok: false, error: "Erreur serveur." });
    }
  };
}

function requireAdmin() {
  return async (req, res, next) => {
    try {
      const user = await getSessionUser(req);
      if (!user) return res.status(401).json({ ok: false, error: "Non connecté." });
      if (!user.is_admin) return res.status(403).json({ ok: false, error: "Accès admin refusé." });
      req.user = user;
      next();
    } catch {
      res.status(500).json({ ok: false, error: "Erreur serveur." });
    }
  };
}

// ===== API AUTH =====
app.post("/api/register", async (req, res) => {
  try {
    const { username, password, invite } = req.body || {};
    if (!username || !password || !invite) {
      return res.status(400).json({ ok: false, error: "Champs manquants." });
    }

    const u = String(username).trim();
    const p = String(password);
    const inv = String(invite).trim().toUpperCase();

    if (u.length < 3 || u.length > 24) return res.status(400).json({ ok: false, error: "Username: 3 à 24 caractères." });
    if (p.length < 6 || p.length > 128) return res.status(400).json({ ok: false, error: "Mot de passe: min 6 caractères." });
    if (!isValidInvite(inv)) return res.status(400).json({ ok: false, error: "Code invitation invalide (inv-XXXXXXXX)." });

    const invRow = await get(`SELECT code, used_by FROM invites WHERE code = ?`, [inv]);
    if (!invRow) return res.status(400).json({ ok: false, error: "Invitation inconnue." });
    if (invRow.used_by) return res.status(400).json({ ok: false, error: "Invitation déjà utilisée." });

    const pass_hash = bcrypt.hashSync(p, 12);

    let userId;
    try {
      const info = await run(`INSERT INTO users(username, pass_hash) VALUES (?, ?)`, [u, pass_hash]);
      userId = info.lastID;
    } catch (e) {
      if (String(e).includes("UNIQUE")) {
        return res.status(400).json({ ok: false, error: "Nom d'utilisateur déjà pris." });
      }
      throw e;
    }

    await run(`UPDATE invites SET used_by = ?, used_at = datetime('now') WHERE code = ?`, [userId, inv]);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ ok: false, error: "Erreur serveur." });
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) return res.status(400).json({ ok: false, error: "Champs manquants." });

    const u = String(username).trim();
    const p = String(password);

    const user = await get(`SELECT id, username, pass_hash, is_admin FROM users WHERE username = ?`, [u]);
    if (!user) return res.status(401).json({ ok: false, error: "Identifiants incorrects." });

    const ok = bcrypt.compareSync(p, user.pass_hash);
    if (!ok) return res.status(401).json({ ok: false, error: "Identifiants incorrects." });

    const token = makeToken(24);
    await run(`INSERT INTO sessions(token, user_id) VALUES (?, ?)`, [token, user.id]);

    res.json({ ok: true, token, username: user.username, is_admin: !!user.is_admin });
  } catch {
    res.status(500).json({ ok: false, error: "Erreur serveur." });
  }
});

app.get("/api/me", requireAuth(), async (req, res) => {
  res.json({ ok: true, user: { id: req.user.id, username: req.user.username, is_admin: !!req.user.is_admin } });
});

app.post("/api/logout", requireAuth(), async (req, res) => {
  try {
    await run(`DELETE FROM sessions WHERE token = ?`, [req.user.token]);
  } catch {}
  res.json({ ok: true });
});

// ===== ADMIN: INVITES =====
app.get("/api/admin/invites", requireAdmin(), async (req, res) => {
  try {
    const rows = await all(
      `
      SELECT code, used_by, used_at, created_at
      FROM invites
      ORDER BY created_at DESC
      LIMIT 200
    `
    );
    res.json({ ok: true, invites: rows });
  } catch {
    res.status(500).json({ ok: false, error: "Erreur serveur." });
  }
});

app.post("/api/admin/invites/create", requireAdmin(), async (req, res) => {
  try {
    const n = Math.max(1, Math.min(50, Number(req.body?.count || 1)));
    const created = [];

    for (let i = 0; i < n; i++) {
      let code;
      do {
        code = makeInvite();
      } while (await get(`SELECT code FROM invites WHERE code = ?`, [code]));

      await run(`INSERT INTO invites(code) VALUES (?)`, [code]);
      created.push(code);
    }

    res.json({ ok: true, created });
  } catch {
    res.status(500).json({ ok: false, error: "Erreur serveur." });
  }
});

// ===== ADMIN: RESET TOKEN =====
app.post("/api/admin/reset/create", requireAdmin(), async (req, res) => {
  try {
    const username = String(req.body?.username || "").trim();
    if (!username) return res.status(400).json({ ok: false, error: "Username manquant." });

    const user = await get(`SELECT id FROM users WHERE username = ?`, [username]);
    if (!user) return res.status(404).json({ ok: false, error: "Utilisateur introuvable." });

    const token = "rst-" + makeToken(16);
    const expRow = await get(`SELECT datetime('now', '+30 minutes') as t`);
    const expiresAt = expRow.t;

    await run(`INSERT INTO password_resets(token, user_id, expires_at) VALUES (?, ?, ?)`, [
      token,
      user.id,
      expiresAt
    ]);

    res.json({ ok: true, token, expires_at: expiresAt });
  } catch {
    res.status(500).json({ ok: false, error: "Erreur serveur." });
  }
});

// ===== RESET CONFIRM =====
app.post("/api/reset/confirm", async (req, res) => {
  try {
    const token = String(req.body?.token || "").trim();
    const newPassword = String(req.body?.newPassword || "");

    if (!token || !newPassword) return res.status(400).json({ ok: false, error: "Champs manquants." });
    if (newPassword.length < 6) return res.status(400).json({ ok: false, error: "Mot de passe: min 6 caractères." });

    const row = await get(
      `
      SELECT token, user_id, expires_at, used_at
      FROM password_resets
      WHERE token = ?
    `,
      [token]
    );

    if (!row) return res.status(400).json({ ok: false, error: "Token invalide." });
    if (row.used_at) return res.status(400).json({ ok: false, error: "Token déjà utilisé." });

    const valid = await get(`SELECT datetime('now') <= ? as ok`, [row.expires_at]);
    if (!valid.ok) return res.status(400).json({ ok: false, error: "Token expiré." });

    const hash = bcrypt.hashSync(newPassword, 12);
    await run(`UPDATE users SET pass_hash = ? WHERE id = ?`, [hash, row.user_id]);
    await run(`UPDATE password_resets SET used_at = datetime('now') WHERE token = ?`, [token]);

    res.json({ ok: true });
  } catch {
    res.status(500).json({ ok: false, error: "Erreur serveur." });
  }
});

// ===== LOCALAI PROXY (NODE -> PYTHON) =====
// Ton Python doit écouter ici: http://127.0.0.1:8000/ask
app.post("/api/localai/ask", requireAuth(), async (req, res) => {
  try {
    const { prompt } = req.body || {};
    const p = String(prompt || "").trim();
    if (!p) return res.status(400).json({ ok: false, error: "Prompt manquant." });

    // On envoie username pour que ton python puisse garder une mémoire par user
    const payload = { username: req.user.username, prompt: p };

    const r = await fetch("http://127.0.0.1:8000/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const data = await r.json().catch(() => ({}));

    if (!r.ok) {
      return res.status(500).json({
        ok: false,
        error: data?.error || data?.detail || "Erreur LocalAI (python)"
      });
    }

    // data attendu: { ok: true, answer: "..." }
    return res.json(data);
  } catch (e) {
    return res.status(500).json({
      ok: false,
      error: "LocalAI indisponible: lance ton serveur python (port 8000)."
    });
  }
});

// ===== START =====
(async () => {
  await initDb();
  const PORT = 3000;
  app.listen(PORT, () => console.log(`http://localhost:${PORT}`));
})();

const express = require("express");
const http = require("http");
const session = require("express-session");
const { Server } = require("socket.io");
const fs = require("fs");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || "change-this-secret-before-public-use",
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "strict", secure: process.env.HTTPS === "1" }
}));
app.use(express.static(path.join(__dirname, "public")));

const PORT = process.env.PORT || 3000;

function requireRole(role) {
  return (req, res, next) => {
    const rank = { player: 1, mod: 2, dev: 3 };
    const current = req.session?.role || "player";
    if (rank[current] >= rank[role]) next();
    else res.status(403).json({ error: "Izin ditolak" });
  };
}

app.post("/api/login", (req, res) => {
  const username = String(req.body?.username || "").trim().slice(0, 16);
  const password = String(req.body?.password || "");
  if (!username || !password) return res.status(400).json({ error: "Username dan password diperlukan" });

  const accountsFile = path.join(__dirname, "accounts.json");
  let accounts = {};
  try { accounts = JSON.parse(fs.readFileSync(accountsFile, "utf8")); } catch {}

  const account = accounts[username];
  if (!account || account.password !== password) {
    return res.status(401).json({ error: "Login gagal" });
  }

  req.session.username = username;
  req.session.role = account.role;
  res.json({ username, role: account.role });
});

app.post("/api/logout", (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get("/api/me", (req, res) => {
  res.json({ username: req.session?.username || null, role: req.session?.role || "player" });
});

app.post("/api/admin/setrole", requireRole("dev"), (req, res) => {
  res.json({ ok: true, message: "Gunakan command /setrole setelah login stabil" });
});

// Socket identity is still session-free in this MVP. Login UI should not be considered secure yet.
server.listen(PORT, "0.0.0.0", () => console.log(`GrowLiteDirt running on port ${PORT}`));

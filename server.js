const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const fs = require("fs");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const WORLD_FILE = path.join(__dirname, "world.json");
const WIDTH = 100;
const HEIGHT = 60;

app.use(express.static(path.join(__dirname, "public")));

const DEVELOPERS = new Set((process.env.DEVELOPERS || "").split(",").map(value => value.trim()).filter(Boolean));
const MODERATORS = new Set((process.env.MODERATORS || "").split(",").map(value => value.trim()).filter(Boolean));

function generateWorld() {
  const world = [];
  for (let y = 0; y < HEIGHT; y++) {
    world[y] = [];
    for (let x = 0; x < WIDTH; x++) {
      let block = 0;
      if (y > 48) block = 1;
      else if (y > 45) block = 2;
      else if (y === 45 && (x + y) % 7 !== 0) block = 3;
      if (x === 0 || x === WIDTH - 1 || y === HEIGHT - 1) block = 1;
      world[y][x] = block;
    }
  }
  return world;
}

function isValidWorld(value) {
  return Array.isArray(value) && value.length === HEIGHT
    && value.every(row => Array.isArray(row) && row.length === WIDTH
      && row.every(block => Number.isInteger(block) && block >= 0 && block <= 5));
}

let world;
try {
  const loadedWorld = JSON.parse(fs.readFileSync(WORLD_FILE, "utf8"));
  world = isValidWorld(loadedWorld) ? loadedWorld : generateWorld();
} catch {
  world = generateWorld();
}

function saveWorld() {
  fs.writeFile(WORLD_FILE, JSON.stringify(world), error => {
    if (error) console.error("World save failed:", error);
  });
}

const players = new Map();

function resolveRole(identity) {
  if (DEVELOPERS.has(identity)) return "dev";
  if (MODERATORS.has(identity)) return "mod";
  return "player";
}

function sanitizeName(value, fallback) {
  if (typeof value !== "string") return fallback;
  return value.trim().replace(/[<>]/g, "").slice(0, 16) || fallback;
}

function findPlayerByName(name) {
  const normalized = name.toLowerCase();
  return [...players.values()].find(player => player.name.toLowerCase() === normalized);
}

io.on("connection", socket => {
  const identity = (socket.handshake.auth && socket.handshake.auth.identity) || socket.handshake.address;
  const player = {
    id: socket.id,
    identity,
    role: resolveRole(identity),
    name: `Grower${Math.floor(1000 + Math.random() * 9000)}`,
    x: 160,
    y: 120,
    vx: 0,
    vy: 0,
    color: ["#60a5fa", "#f472b6", "#34d399", "#fbbf24", "#a78bfa"][Math.floor(Math.random() * 5)]
  };
  players.set(socket.id, player);

  socket.emit("init", { world, player, players: [...players.values()] });
  socket.broadcast.emit("playerJoin", player);

  socket.on("setName", name => {
    player.name = sanitizeName(name, player.name);
    io.emit("playerUpdate", player);
  });

  socket.on("move", input => {
    if (!input || typeof input !== "object") return;
    player.x = Number.isFinite(input.x) ? Math.max(0, Math.min(WIDTH * 32 - 32, input.x)) : player.x;
    player.y = Number.isFinite(input.y) ? Math.max(0, Math.min(HEIGHT * 32 - 50, input.y)) : player.y;
    player.vx = Number.isFinite(input.vx) ? input.vx : 0;
    player.vy = Number.isFinite(input.vy) ? input.vy : 0;
    socket.broadcast.emit("playerUpdate", player);
  });

  socket.on("blockChange", change => {
    if (!change || !Number.isInteger(change.x) || !Number.isInteger(change.y)) return;
    const { x, y } = change;
    if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) return;
    const block = Number.isInteger(change.block) ? Math.max(0, Math.min(5, change.block)) : 0;
    world[y][x] = block;
    io.emit("blockChange", { x, y, block });
  });

  socket.on("chat", message => {
    if (typeof message !== "string") return;
    const text = message.trim().replace(/[<>]/g, "").slice(0, 200);
    if (!text) return;
    io.emit("chat", { name: player.name, role: player.role, text, channel: "global", time: Date.now() });
  });

  socket.on("command", rawCommand => {
    if (typeof rawCommand !== "string") return;
    const parts = rawCommand.trim().split(/\s+/);
    const command = (parts.shift() || "").toLowerCase().replace(/^\//, "");

    if (command === "help") {
      const available = player.role === "dev"
        ? ["/help", "/who", "/me <pesan>", "/kick <nama>", "/clearchat", "/resetworld", "/setrole <nama> player|mod|dev"]
        : player.role === "mod"
          ? ["/help", "/who", "/me <pesan>", "/kick <nama>", "/clearchat"]
          : ["/help", "/who", "/me <pesan>"];
      socket.emit("commandResult", { ok: true, text: available.join("  |  ") });
      return;
    }

    if (command === "who") {
      socket.emit("commandResult", { ok: true, text: `${players.size} pemain online` });
      return;
    }

    if (command === "me") {
      const text = parts.join(" ").slice(0, 200);
      if (text) io.emit("chat", { name: player.name, role: player.role, text: `* ${text}`, channel: "global", time: Date.now() });
      return;
    }

    if (player.role === "mod" || player.role === "dev") {
      if (command === "kick") {
        const target = findPlayerByName(parts.join(" "));
        if (!target) return socket.emit("commandResult", { ok: false, text: "Pemain tidak ditemukan" });
        const targetSocket = io.sockets.sockets.get(target.id);
        targetSocket?.emit("kicked", { by: player.name, reason: "Dikeluarkan oleh moderator" });
        targetSocket?.disconnect(true);
        io.emit("system", { text: `${target.name} dikeluarkan oleh ${player.name}` });
        return;
      }

      if (command === "clearchat") {
        io.emit("clearChat");
        io.emit("system", { text: `Global chat dibersihkan oleh ${player.name}` });
        return;
      }
    }

    if (player.role === "dev") {
      if (command === "resetworld") {
        world = generateWorld();
        io.emit("worldReset", world);
        saveWorld();
        io.emit("system", { text: `Dunia di-reset oleh ${player.name}` });
        return;
      }

      if (command === "setrole") {
        const targetName = parts.shift();
        const role = parts.shift();
        const target = findPlayerByName(targetName || "");
        if (!target || !["player", "mod", "dev"].includes(role)) {
          return socket.emit("commandResult", { ok: false, text: "Gunakan: /setrole <nama> player|mod|dev" });
        }
        target.role = role;
        io.emit("playerUpdate", target);
        if (role === "mod") MODERATORS.add(target.identity);
        if (role === "dev") DEVELOPERS.add(target.identity);
        socket.emit("commandResult", { ok: true, text: `${target.name} sekarang berperan sebagai ${role}` });
        return;
      }
    }

    socket.emit("commandResult", { ok: false, text: "Perintah tidak dikenali atau tidak memiliki izin" });
  });

  socket.on("disconnect", () => {
    players.delete(socket.id);
    io.emit("playerLeave", socket.id);
  });
});

setInterval(saveWorld, 5000);
server.listen(PORT, "0.0.0.0", () => console.log(`GrowLiteDirt running on port ${PORT}`));

process.on("SIGINT", () => {
  saveWorld();
  server.close(() => process.exit(0));
});

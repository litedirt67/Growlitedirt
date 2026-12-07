const socket = io();
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const TILE = 32;
const WIDTH = 100;
const HEIGHT = 60;
const BLOCK_NAMES = ["Udara", "Tanah", "Rumput", "Batu", "Kayu", "Kristal"];
let world = [];
let players = new Map();
let me;
let selectedBlock = 1;
let cameraX = 0;
let cameraY = 0;

const keys = {};
const blockTextures = new Map();

function hash(x, y, seed = 0) {
  let value = Math.imul(x + seed * 31, 374761393) + Math.imul(y + seed * 17, 668265263);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return (value ^ (value >>> 16)) >>> 0;
}

function makeTexture(type) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 16;
  const pixel = tile.getContext("2d");
  const palette = {
    1: { base: "#80502f", dark: "#57351f", light: "#a96e3e", accent: "#bb8050" },
    2: { base: "#80502f", dark: "#57351f", light: "#a96e3e", accent: "#65b84c" },
    3: { base: "#777d83", dark: "#4b525b", light: "#aeb5ba", accent: "#91999f" },
    4: { base: "#9b6337", dark: "#603b25", light: "#c18a51", accent: "#d3a266" },
    5: { base: "#174b67", dark: "#102b47", light: "#abf7ff", accent: "#42d7ee" }
  }[type];

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      let color = palette.base;
      const noise = hash(x, y, type) % 13;
      if (noise === 0 || noise === 1) color = palette.dark;
      else if (noise === 2) color = palette.light;
      else if (noise === 3) color = palette.accent;

      if (type === 2 && y < 4 + (hash(x, 0, 7) % 2)) color = y === 3 ? "#397c3b" : palette.accent;
      if (type === 3 && (x + (y % 4) * 2) % 8 === 0) color = palette.light;
      if (type === 4 && (y === 0 || y === 7 || y === 8 || y === 15)) color = palette.dark;
      if (type === 4 && (x === 3 || x === 12)) color = palette.light;
      if (type === 5) {
        const edge = Math.min(x, y, 15 - x, 15 - y);
        if (edge === 0 || edge === 1) color = palette.dark;
        if ((x === 7 || x === 8) && y >= 3 && y <= 12) color = palette.accent;
        if (x === 6 && y >= 4 && y <= 9) color = palette.light;
        if (y === 12 && x >= 5 && x <= 10) color = palette.accent;
      }
      pixel.fillStyle = color;
      pixel.fillRect(x, y, 1, 1);
    }
  }
  pixel.fillStyle = "rgba(255,255,255,.25)";
  pixel.fillRect(1, 1, 14, 1);
  blockTextures.set(type, tile);
  return tile;
}

for (let block = 1; block <= 5; block++) makeTexture(block);
for (const preview of document.querySelectorAll(".block-preview")) {
  const block = Number(preview.parentElement.dataset.block);
  const previewContext = preview.getContext("2d");
  previewContext.imageSmoothingEnabled = false;
  previewContext.drawImage(blockTextures.get(block), 0, 0, 32, 32);
}

function resize() {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  ctx.imageSmoothingEnabled = false;
}
resize();
addEventListener("resize", resize);

socket.on("init", data => {
  world = data.world;
  me = data.player;
  players = new Map(data.players.map(player => [player.id, player]));
  document.getElementById("nameInput").value = me.name;
});
socket.on("playerJoin", player => players.set(player.id, player));
socket.on("playerUpdate", player => players.set(player.id, player));
socket.on("playerLeave", id => players.delete(id));
socket.on("blockChange", ({ x, y, block }) => {
  if (world[y]) world[y][x] = block;
});

socket.on("chat", ({ name, text }) => {
  const line = document.createElement("div");
  line.className = "message";
  line.textContent = `${name}: ${text}`;
  document.getElementById("messages").appendChild(line);
  const messages = document.getElementById("messages");
  while (messages.children.length > 7) messages.firstChild.remove();
});

const nameInput = document.getElementById("nameInput");
nameInput.addEventListener("change", () => socket.emit("setName", nameInput.value));

addEventListener("keydown", event => {
  if (event.target.tagName === "INPUT") {
    if (event.key === "Enter" && event.target.id === "chatInput") {
      socket.emit("chat", event.target.value);
      event.target.value = "";
      event.target.blur();
      document.getElementById("chatBox").classList.remove("open");
    }
    return;
  }
  if (event.key.toLowerCase() === "t") {
    document.getElementById("chatBox").classList.add("open");
    document.getElementById("chatInput").focus();
  }
  keys[event.key.toLowerCase()] = true;
});
addEventListener("keyup", event => { keys[event.key.toLowerCase()] = false; });

function setupMobileButton(id, key) {
  const button = document.getElementById(id);
  const down = event => { event.preventDefault(); keys[key] = true; };
  const up = event => { event.preventDefault(); keys[key] = false; };
  button.addEventListener("pointerdown", down);
  button.addEventListener("pointerup", up);
  button.addEventListener("pointercancel", up);
  button.addEventListener("pointerleave", up);
}
setupMobileButton("left", "a");
setupMobileButton("right", "d");
setupMobileButton("jump", "w");

for (const button of document.querySelectorAll(".block")) {
  button.addEventListener("click", () => {
    document.querySelector(".block.active")?.classList.remove("active");
    button.classList.add("active");
    selectedBlock = Number(button.dataset.block);
    document.getElementById("selectedName").textContent = BLOCK_NAMES[selectedBlock].toUpperCase();
  });
}
document.querySelector(".block")?.classList.add("active");

canvas.addEventListener("contextmenu", event => event.preventDefault());
canvas.addEventListener("pointerdown", event => {
  if (event.target !== canvas || !me) return;
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((event.clientX - rect.left + cameraX) / TILE);
  const y = Math.floor((event.clientY - rect.top + cameraY) / TILE);
  const block = event.button === 2 ? 0 : selectedBlock;
  socket.emit("blockChange", { x, y, block });
});

function solidAt(x, y) {
  const tx = Math.floor(x / TILE);
  const ty = Math.floor(y / TILE);
  return ty >= 0 && ty < HEIGHT && tx >= 0 && tx < WIDTH && world[ty]?.[tx] !== 0;
}

let lastTime = performance.now();
function update(time) {
  const dt = Math.min((time - lastTime) / 1000, 0.033);
  lastTime = time;
  if (!me) { requestAnimationFrame(update); return; }

  const left = keys.a || keys.arrowleft;
  const right = keys.d || keys.arrowright;
  const jump = keys.w || keys.arrowup || keys[" "];
  if (left) me.vx -= 1100 * dt;
  if (right) me.vx += 1100 * dt;
  if (!left && !right) me.vx *= Math.pow(0.001, dt);
  me.vx = Math.max(-220, Math.min(220, me.vx));

  me.vy += 850 * dt;
  if (jump && (solidAt(me.x + 12, me.y + 50) || solidAt(me.x + 20, me.y + 50)) && me.vy >= 0) me.vy = -420;

  const nextX = me.x + me.vx * dt;
  if (!solidAt(nextX + 4, me.y + 10) && !solidAt(nextX + 28, me.y + 44)) me.x = nextX;
  else me.vx = 0;

  const nextY = me.y + me.vy * dt;
  if (!solidAt(me.x + 4, nextY + 10) && !solidAt(me.x + 28, nextY + 44) && !solidAt(me.x + 4, nextY + 48) && !solidAt(me.x + 28, nextY + 48)) me.y = nextY;
  else me.vy = 0;

  me.x = Math.max(0, Math.min(WIDTH * TILE - 32, me.x));
  me.y = Math.max(0, Math.min(HEIGHT * TILE - 50, me.y));
  players.set(me.id, me);
  socket.emit("move", { x: me.x, y: me.y, vx: me.vx, vy: me.vy });

  cameraX += (me.x - innerWidth / 2 - cameraX) * 0.08;
  cameraY += (me.y - innerHeight / 2 - cameraY) * 0.08;
  cameraX = Math.max(0, Math.min(WIDTH * TILE - innerWidth, cameraX));
  cameraY = Math.max(0, Math.min(HEIGHT * TILE - innerHeight, cameraY));
  draw();
  requestAnimationFrame(update);
}

function drawBlock(x, y, block) {
  const px = x * TILE - cameraX;
  const py = y * TILE - cameraY;
  const texture = blockTextures.get(block);
  if (texture) ctx.drawImage(texture, px, py, TILE, TILE);
  ctx.strokeStyle = "rgba(10,18,24,.24)";
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawPlayer(player, x, y) {
  const color = player.color || "#55a9df";
  ctx.fillStyle = "rgba(16,28,40,.25)";
  ctx.fillRect(x + 3, y + 45, 26, 5);
  ctx.fillStyle = "#263b4d";
  ctx.fillRect(x + 6, y + 26, 20, 20);
  ctx.fillStyle = color;
  ctx.fillRect(x + 5, y + 16, 22, 19);
  ctx.fillStyle = "#efc29c";
  ctx.fillRect(x + 8, y + 3, 16, 15);
  ctx.fillStyle = "#533a32";
  ctx.fillRect(x + 7, y, 18, 5);
  ctx.fillRect(x + 6, y + 3, 3, 7);
  ctx.fillStyle = "#172332";
  ctx.fillRect(x + 12, y + 9, 2, 2);
  ctx.fillRect(x + 19, y + 9, 2, 2);
  ctx.fillStyle = "#f5f0df";
  ctx.fillRect(x + 8, y + 20, 16, 3);
  ctx.fillStyle = "#27384a";
  ctx.fillRect(x + 8, y + 35, 7, 11);
  ctx.fillRect(x + 18, y + 35, 7, 11);

  ctx.fillStyle = "white";
  ctx.font = "12px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.strokeStyle = "rgba(0,0,0,.75)";
  ctx.lineWidth = 3;
  ctx.strokeText(player.name, x + 16, y - 7);
  ctx.fillText(player.name, x + 16, y - 7);
}

function draw() {
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  const gradient = ctx.createLinearGradient(0, 0, 0, innerHeight);
  gradient.addColorStop(0, "#80c9e8");
  gradient.addColorStop(1, "#d6e7d6");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, innerWidth, innerHeight);

  ctx.fillStyle = "rgba(255,248,211,.76)";
  ctx.beginPath();
  ctx.arc(innerWidth * 0.78 - cameraX * 0.08, innerHeight * 0.2, 34, 0, Math.PI * 2);
  ctx.fill();

  const startX = Math.max(0, Math.floor(cameraX / TILE));
  const endX = Math.min(WIDTH, Math.ceil((cameraX + innerWidth) / TILE));
  const startY = Math.max(0, Math.floor(cameraY / TILE));
  const endY = Math.min(HEIGHT, Math.ceil((cameraY + innerHeight) / TILE));
  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) if (world[y]?.[x]) drawBlock(x, y, world[y][x]);
  }
  for (const player of players.values()) drawPlayer(player, player.x - cameraX, player.y - cameraY);
}

requestAnimationFrame(update);

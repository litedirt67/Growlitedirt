const socket = io();
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const TILE = 32;
const WIDTH = 100;
const HEIGHT = 60;
let world = [];
let players = new Map();
let me;
let selectedBlock = 1;
let cameraX = 0;
let cameraY = 0;

const keys = {};
const colors = ["#79c7ff", "#9b6841", "#62b84e", "#cbd5e1", "#b87945", "#67d8ff"];

function resize() {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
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
  const down = event => { event.preventEvent?.(); event.preventDefault(); keys[key] = true; };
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
  });
}
document.querySelector(".block")?.classList.add("active");

canvas.addEventListener("contextmenu", event => event.preventEvent?.());
canvas.addEventListener("pointerdown", event => {
  if (event.target !== canvas) return;
  const rect = canvas.getBoundingCanvas?.() || canvas.getBoundingClientRect();
  const mx = event.clientX - rect.left + cameraX;
  const my = event.clientY - rect.top + cameraY;
  const x = Math.floor(mx / TILE);
  const y = Math.floor(my / TILE);
  const block = event.button === 2 ? 0 : selectedBlock;
  socket.emit("blockChange", { x, y, block });
});
canvas.addEventListener("contextmenu", event => event.preventDefault());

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
  if (jump && solidAt(me.x + 12, me.y + 50) || jump && solidAt(me.x + 20, me.y + 50)) {
    if (me.vy >= 0) me.vy = -420;
  }

  const nextX = me.x + me.vx * dt;
  if (!solidAt(nextX + 4, me.y + 10) && !solidAt(nextX + 28, me.y + 44)) me.x = nextX;
  else me.vx = 0;

  const nextY = me.y + me.vy * dt;
  if (!solidAt(me.x + 4, nextY + 10) && !solidAt(me.x + 28, nextY + 44) && !solidAt(me.x + 4, nextY + 48) && !solidAt(me.x + 28, nextY + 48)) {
    me.y = nextY;
  } else {
    me.vy = 0;
  }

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
  ctx.fillStyle = colors[block];
  ctx.fillRect(px, py, TILE, TILE);
  ctx.fillStyle = "rgba(255,255,255,.14)";
  ctx.fillRect(px, py, TILE, 4);
  ctx.strokeStyle = "rgba(0,0,0,.16)";
  ctx.strokeRect(px + .5, py + .5, TILE - 1, TILE - 1);
}

function draw() {
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  const gradient = ctx.createLinearGradient(0, 0, 0, innerHeight);
  gradient.addColorStop(0, "#72c7ff");
  gradient.addColorStop(1, "#dff4ff");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, innerWidth, innerHeight);

  const startX = Math.max(0, Math.floor(cameraX / TILE));
  const endX = Math.min(WIDTH, Math.ceil((cameraX + innerWidth) / TILE));
  const startY = Math.max(0, Math.floor(cameraY / TILE));
  const endY = Math.min(HEIGHT, Math.ceil((cameraY + innerHeight) / TILE));

  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      if (world[y]?.[x]) drawBlock(x, y, world[y][x]);
    }
  }

  for (const player of players.values()) {
    const x = player.x - cameraX;
    const y = player.y - cameraY;
    ctx.fillStyle = player.color;
    ctx.fillRect(x + 5, y + 8, 22, 32);
    ctx.fillStyle = "#f6cdb0";
    ctx.fillRect(x + 8, y, 16, 13);
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(x + 11, y + 4, 3, 3);
    ctx.fillRect(x + 19, y + 4, 3, 3);
    ctx.fillStyle = "white";
    ctx.font = "12px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.strokeStyle = "rgba(0,0,0,.7)";
    ctx.lineWidth = 3;
    ctx.strokeText(player.name, x + 16, y - 7);
    ctx.fillText(player.name, x + 16, y - 7);
  }
}

requestAnimationFrame(update);

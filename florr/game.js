"use strict";

const byId = (id) => document.getElementById(id);
const arena = byId("arena");
const canvas = byId("world");
const ctx = canvas.getContext("2d");
if (navigator.maxTouchPoints > 0) document.documentElement.classList.add("touch");
const tau = Math.PI * 2;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const mapWidth = 2640;
const mapHeight = 2080;
const stock = 20;
const storageKey = "nightbloom.loadout.v1";
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const random = (low, high) => low + Math.random() * (high - low);

const petals = {
  star:   { name: "星瓣", color: "#e5ba76", shape: 5, hp: 24, damage: 13, delay: 2, description: "攻守均衡，适合保持连续输出。" },
  thorn:  { name: "荆芒", color: "#fd968d", shape: 3, hp: 14, damage: 24, delay: 2.8, description: "伤害高，适合趁敌人靠近时突击。" },
  shell:  { name: "岩壳", color: "#b1bcf0", shape: 6, hp: 55, damage: 7, delay: 3, description: "耐久较高，收拢时可挡住近身的怪物。" },
  moss:   { name: "苔心", color: "#a7e4c1", shape: 4, hp: 20, damage: 5, delay: 2.2, heal: 1.1, description: "保持完整时持续缓慢恢复生命。" },
  frost:  { name: "霜晶", color: "#98dded", shape: 4, hp: 19, damage: 10, delay: 2.8, slow: 1.5, description: "命中的怪物会暂时减速。" },
  bloom:  { name: "回芽", color: "#f4a8cc", shape: 5, hp: 15, damage: 9, delay: .75, description: "破碎后很快长回，可频繁接战。" },
  seed:   { name: "磁种", color: "#cdb2ff", shape: 2, hp: 21, damage: 8, delay: 2, magnet: 90, description: "吸引更远处的月露，方便在战斗中回血。" },
  amber:  { name: "琥珀", color: "#ffc879", shape: 6, hp: 38, damage: 14, delay: 3.8, description: "兼顾伤害和耐久，破碎后再生较慢。" },
  spark:  { name: "电穗", color: "#ede481", shape: 3, hp: 16, damage: 13, delay: 2.5, chain: 12, description: "命中时电流会跳向附近的另一个怪物。" },
  gust:   { name: "风羽", color: "#c2efe2", shape: 2, hp: 18, damage: 9, delay: 1.7, speed: 18, description: "保持完整时提升移动速度。" },
  prism:  { name: "棱片", color: "#ddbcff", shape: 4, hp: 14, damage: 16, delay: 3, reach: 18, description: "轨道较远，可以提前触碰怪物。" },
  root:   { name: "钩根", color: "#efb199", shape: 5, hp: 32, damage: 12, delay: 2.5, push: 29, description: "命中时把怪物推远，拉开距离。" }
};

const enemies = {
  mite: { name: "灯螨", color: "#ecab85", r: 15, speed: 97, hp: 31, damage: 9 },
  beetle: { name: "盾甲虫", color: "#b5b4ec", r: 24, speed: 61, hp: 83, damage: 18 },
  wisp: { name: "绒蛾", color: "#e1a8da", r: 18, speed: 79, hp: 52, damage: 12 },
  monarch: { name: "月冠蛾", color: "#ffc38b", r: 43, speed: 66, hp: 315, damage: 27 }
};
const initial = ["star", "thorn", "shell", "moss", "frost", "bloom"];
let equipped = initial.slice();
try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (Array.isArray(saved) && saved.length === initial.length && saved.every((id) => Object.hasOwn(petals, id))) {
    equipped = saved;
  }
} catch {
  // The game can run with browser storage disabled.
}

const keys = new Set();
const touch = { id: null, x: 0, y: 0, dx: 0, dy: 0 };
const mouse = { active: false, x: 0, y: 0, attack: false, guard: false };
const view = { width: 1, height: 1, scale: 1, x: mapWidth / 2, y: mapHeight / 2 };
let selected = 0;
let state = "ready";
let player;
let orbit;
let mobs;
let drops;
let particles;
let wave;
let remaining;
let spawnTimer;
let intermission;
let kills;
let clock = 0;
let angle = 0;
let orbitRadius = 61;
let touchAttack = false;
let touchGuard = false;

function makePetal(id) {
  return { ...petals[id], hp: petals[id].hp, cooldown: 0, hitAt: 0, x: 0, y: 0 };
}

function petalArt(draw, x, y, radius, petal, rotation = 0) {
  draw.save();
  draw.translate(x, y);
  draw.rotate(rotation);
  draw.fillStyle = petal.color;
  draw.strokeStyle = "#292034";
  draw.lineWidth = Math.max(1.3, radius * .15);
  draw.lineJoin = "round";
  draw.beginPath();
  if (petal.shape === 2) {
    draw.ellipse(0, 0, radius * .64, radius, 0, 0, tau);
  } else {
    const points = petal.shape * 2;
    for (let i = 0; i < points; i++) {
      const a = i * tau / points - Math.PI / 2;
      const r = i % 2 ? radius * (petal.shape === 6 ? .86 : .53) : radius;
      draw.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    draw.closePath();
  }
  draw.fill();
  draw.stroke();
  draw.fillStyle = "#fff8edac";
  draw.beginPath();
  draw.ellipse(-radius * .13, -radius * .16, radius * .22, radius * .34, -.4, 0, tau);
  draw.fill();
  draw.restore();
}

function icon(id) {
  const image = document.createElement("canvas");
  image.className = "icon";
  image.width = image.height = 64;
  image.setAttribute("aria-hidden", "true");
  petalArt(image.getContext("2d"), 32, 32, 28, petals[id]);
  return image;
}

function label(text, className) {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

function detail(id) {
  const petal = petals[id];
  byId("detail").textContent = petal.description;
  byId("detail").title = `伤害 ${petal.damage}　耐久 ${petal.hp}　再生 ${petal.delay} 秒`;
}

const inventoryButtons = Object.keys(petals).map((id) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "tile item";
  button.dataset.petal = id;
  button.setAttribute("aria-label", `${petals[id].name}，拥有 ${stock} 个`);
  button.append(icon(id), label(petals[id].name, "label"), label(stock, "count"));
  button.addEventListener("pointerenter", () => detail(id));
  button.addEventListener("focus", () => detail(id));
  button.addEventListener("click", () => {
    if (equipped[selected] !== id) {
      equipped[selected] = id;
      orbit[selected] = makePetal(id);
      try {
        localStorage.setItem(storageKey, JSON.stringify(equipped));
      } catch {
        // Keep the new loadout in memory.
      }
      drawSlot(selected);
    }
    syncSelection();
  });
  byId("items").append(button);
  return button;
});
byId("variety").textContent = `${inventoryButtons.length} 种`;

const slotButtons = equipped.map((_, index) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "tile slot";
  button.addEventListener("click", () => chooseSlot(index));
  byId("slots").append(button);
  return button;
});

function drawSlot(index) {
  const id = equipped[index];
  const button = slotButtons[index];
  button.replaceChildren(icon(id), label(petals[id].name, "label"), label(index + 1, "slot-number"));
  button.setAttribute("aria-label", `槽位 ${index + 1}，${petals[id].name}`);
}

function syncSelection() {
  slotButtons.forEach((button, index) => button.setAttribute("aria-pressed", index === selected));
  inventoryButtons.forEach((button) => button.setAttribute("aria-pressed", button.dataset.petal === equipped[selected]));
}

function chooseSlot(index) {
  selected = index;
  detail(equipped[index]);
  syncSelection();
}

function reset() {
  player = { x: mapWidth / 2, y: mapHeight / 2, hp: 100, hurt: 0, dx: 0, dy: 0 };
  view.x = player.x;
  view.y = player.y;
  orbit = equipped.map(makePetal);
  mobs = [];
  drops = [];
  particles = [];
  wave = 0;
  kills = 0;
  remaining = 0;
  spawnTimer = 0;
  intermission = 0;
  angle = 0;
  orbitRadius = 61;
  clearInput();
  syncHealth();
  syncScore();
}

function clearInput() {
  keys.clear();
  mouse.active = mouse.attack = mouse.guard = false;
  touchAttack = touchGuard = false;
  touch.dx = touch.dy = 0;
  touch.id = null;
  byId("attack-touch").classList.remove("active");
  byId("guard-touch").classList.remove("active");
}

function syncHealth() {
  const hp = Math.ceil(player.hp);
  byId("hp").value = hp;
  byId("hp-text").value = `${hp} / 100`;
}

function syncScore() {
  byId("wave").textContent = wave || "—";
  byId("kills").textContent = kills;
}

function setState(next) {
  state = next;
  const running = state === "playing";
  const paused = state === "paused";
  byId("overlay").hidden = running;
  arena.classList.toggle("playing", running);
  byId("pause").disabled = !(running || paused);
  byId("pause").firstChild.textContent = paused ? "继续 " : "暂停 ";
  byId("next").disabled = !running;
  byId("restart").disabled = state === "ready";
  if (running) {
    byId("status").textContent = "波次进行中";
    byId("begin").blur();
    return;
  }
  clearInput();
  byId("overlay-title").textContent = paused ? "已暂停" : "挑战结束";
  byId("overlay-info").textContent = paused ? "继续前可以调整配装。" : `抵达第 ${wave} 波，击败 ${kills} 只怪物。`;
  byId("overlay-kicker").textContent = "单人沙盒";
  byId("begin").firstChild.textContent = paused ? "继续挑战 " : "重新挑战 ";
  byId("status").textContent = paused ? "暂停中" : "等待重新开始";
}

function nextWave() {
  wave++;
  mobs.length = 0;
  remaining = Math.min(42, 4 + wave * 2);
  spawnTimer = .15;
  intermission = 0;
  syncScore();
  byId("status").textContent = wave % 5 === 0 ? "月冠蛾出现" : "波次进行中";
}

function start() {
  reset();
  setState("playing");
  nextWave();
}

function spawn() {
  const roll = Math.random();
  const type = wave % 5 === 0 && remaining === Math.min(42, 4 + wave * 2)
    ? "monarch"
    : wave >= 3 && roll > .78 ? "wisp" : wave >= 2 && roll > .54 ? "beetle" : "mite";
  const mob = enemies[type];
  const heading = random(0, tau);
  const distance = Math.max(320, Math.min(510, view.width / view.scale * .53));
  const hp = mob.hp * (1 + Math.min(wave - 1, 48) * .075);
  mobs.push({
    ...mob, type, hp, maxHp: hp,
    x: clamp(player.x + Math.cos(heading) * distance, 45, mapWidth - 45),
    y: clamp(player.y + Math.sin(heading) * distance, 45, mapHeight - 45),
    phase: random(0, tau), facing: heading + Math.PI, slowUntil: 0, flash: 0, bodyHit: 0
  });
}

function burst(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const heading = random(0, tau);
    const speed = random(20, 118);
    const life = random(.19, .43);
    particles.push({ x, y, dx: Math.cos(heading) * speed, dy: Math.sin(heading) * speed, life, total: life, color });
  }
}

function update(dt) {
  let dx = Number(keys.has("d") || keys.has("arrowright")) - Number(keys.has("a") || keys.has("arrowleft"));
  let dy = Number(keys.has("s") || keys.has("arrowdown")) - Number(keys.has("w") || keys.has("arrowup"));
  if (touch.id !== null) {
    dx = touch.dx / 45;
    dy = touch.dy / 45;
  } else if (dx === 0 && dy === 0 && mouse.active) {
    dx = (mouse.x - view.width / 2 - (player.x - view.x) * view.scale) / 85;
    dy = (mouse.y - view.height / 2 - (player.y - view.y) * view.scale) / 85;
    if (Math.hypot(dx, dy) < .14) dx = dy = 0;
  }
  const divisor = Math.max(1, Math.hypot(dx, dy));
  const defending = keys.has("shift") || mouse.guard || touchGuard;
  const attacking = !defending && (keys.has(" ") || mouse.attack || touchAttack);
  const intact = orbit.filter((petal) => petal.cooldown <= 0);
  const speed = (240 + intact.reduce((sum, petal) => sum + (petal.speed || 0), 0)) * (defending ? .78 : 1);
  player.dx = dx / divisor;
  player.dy = dy / divisor;
  player.x = clamp(player.x + player.dx * speed * dt, 28, mapWidth - 28);
  player.y = clamp(player.y + player.dy * speed * dt, 28, mapHeight - 28);
  view.x += (player.x - view.x) * Math.min(1, dt * 13);
  view.y += (player.y - view.y) * Math.min(1, dt * 13);
  player.hp = Math.min(100, player.hp + intact.reduce((sum, petal) => sum + (petal.heal || 0), 0) * dt);

  orbitRadius += ((attacking ? 115 : defending ? 39 : 61) - orbitRadius) * Math.min(1, dt * 11);
  angle += dt * (attacking ? 2.85 : 2);
  const instant = byId("instant").checked;
  orbit.forEach((petal, index) => {
    const theta = angle + index * tau / orbit.length;
    const r = orbitRadius + (petal.reach || 0) * (defending ? .3 : 1);
    petal.x = player.x + Math.cos(theta) * r;
    petal.y = player.y + Math.sin(theta) * r;
    if (petal.cooldown > 0) {
      petal.cooldown = instant ? 0 : Math.max(0, petal.cooldown - dt);
      if (petal.cooldown === 0) petal.hp = petals[equipped[index]].hp;
    }
  });

  if (remaining > 0) {
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawn();
      remaining--;
      spawnTimer = Math.max(.20, .66 - wave * .025);
    }
  }

  for (const mob of mobs) {
    const toward = Math.atan2(player.y - mob.y, player.x - mob.x);
    mob.facing = toward + (mob.type === "wisp" ? Math.sin(clock * 5 + mob.phase) * .48 : 0);
    const movement = mob.speed * (mob.slowUntil > clock ? .43 : 1) * dt;
    if (Math.hypot(player.x - mob.x, player.y - mob.y) > 14) {
      mob.x = clamp(mob.x + Math.cos(mob.facing) * movement, mob.r, mapWidth - mob.r);
      mob.y = clamp(mob.y + Math.sin(mob.facing) * movement, mob.r, mapHeight - mob.r);
    }
    for (const petal of orbit) {
      if (mob.hp <= 0 || petal.cooldown > 0 || petal.hitAt > clock) continue;
      if (Math.hypot(mob.x - petal.x, mob.y - petal.y) >= mob.r + 10) continue;
      petal.hitAt = clock + .22;
      mob.hp -= petal.damage * (attacking ? 1.25 : defending ? .7 : 1);
      mob.flash = clock + .1;
      if (petal.slow) mob.slowUntil = clock + petal.slow;
      if (petal.push) {
        mob.x = clamp(mob.x - Math.cos(toward) * petal.push, mob.r, mapWidth - mob.r);
        mob.y = clamp(mob.y - Math.sin(toward) * petal.push, mob.r, mapHeight - mob.r);
      }
      if (petal.chain) {
        const target = mobs.find((other) => other !== mob && other.hp > 0 && Math.hypot(other.x - mob.x, other.y - mob.y) < 112);
        if (target) {
          target.hp -= petal.chain;
          target.flash = clock + .15;
          burst(target.x, target.y, petal.color, 5);
        }
      }
      petal.hp -= mob.damage * (defending ? .46 : .85);
      burst(petal.x, petal.y, petal.color, 4);
      if (petal.hp <= 0) {
        petal.cooldown = petal.delay;
        burst(petal.x, petal.y, petal.color, 7);
      }
    }
    if (mob.hp > 0 && player.hurt <= clock && Math.hypot(mob.x - player.x, mob.y - player.y) < mob.r + 19) {
      if (!byId("god").checked) {
        player.hp = Math.max(0, player.hp - mob.damage * (defending ? .33 : 1));
        player.hurt = clock + .56;
        burst(player.x, player.y, "#ff9caa", 8);
      }
    }
  }
  const dropReach = 46 + intact.reduce((sum, petal) => sum + (petal.magnet || 0), 0);
  mobs = mobs.filter((mob) => {
    if (mob.hp > 0) return true;
    kills++;
    drops.push({ x: mob.x, y: mob.y, life: 19, hp: mob.type === "monarch" ? 24 : 5 });
    burst(mob.x, mob.y, mob.color, 12);
    syncScore();
    return false;
  });
  drops = drops.filter((drop) => {
    drop.life -= dt;
    const distance = Math.hypot(player.x - drop.x, player.y - drop.y);
    if (distance < 22) {
      player.hp = Math.min(100, player.hp + drop.hp);
      return false;
    }
    if (distance < dropReach) {
      const step = Math.min(1, dt * 280 / distance);
      drop.x += (player.x - drop.x) * step;
      drop.y += (player.y - drop.y) * step;
    }
    return drop.life > 0;
  });
  particles = particles.filter((particle) => {
    particle.x += particle.dx * dt;
    particle.y += particle.dy * dt;
    particle.life -= dt;
    return particle.life > 0;
  });
  syncHealth();
  orbit.forEach((petal, index) => slotButtons[index].classList.toggle("reloading", petal.cooldown > 0));
  if (player.hp <= 0) {
    setState("over");
    return;
  }
  if (mobs.length === 0 && remaining === 0) {
    if (intermission === 0) byId("status").textContent = "波次清场 · 准备下一波";
    intermission += dt;
    if (intermission > 2.4) nextWave();
  }
}

let seed = 12027;
function seeded() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}

const garden = document.createElement("canvas");
garden.width = mapWidth;
garden.height = mapHeight;
const land = garden.getContext("2d");
const landscape = land.createLinearGradient(0, 0, mapWidth, mapHeight);
landscape.addColorStop(0, "#393448");
landscape.addColorStop(.51, "#2c303f");
landscape.addColorStop(1, "#262939");
land.fillStyle = landscape;
land.fillRect(0, 0, mapWidth, mapHeight);
land.save();
land.translate(mapWidth / 2, mapHeight / 2);
land.rotate(-.43);
for (let i = 0; i < 10; i++) {
  land.beginPath();
  const r = 165 + i * 107;
  for (let point = 0; point <= 200; point++) {
    const heading = point * tau / 200;
    const curve = r + Math.sin(heading * 3 + .8) * (12 + i * 5) + Math.cos(heading * 5) * 25;
    land.lineTo(Math.cos(heading) * curve * 1.27, Math.sin(heading) * curve * .83);
  }
  land.strokeStyle = i % 3 === 0 ? "#8d70983b" : "#bca2ce25";
  land.lineWidth = i % 3 === 0 ? 2 : 1;
  land.stroke();
}
land.restore();

for (let patch = 0; patch < 40; patch++) {
  const x = seeded() * mapWidth;
  const y = seeded() * mapHeight;
  const r = 65 + seeded() * 134;
  const halo = land.createRadialGradient(x, y, 0, x, y, r);
  halo.addColorStop(0, patch % 2 ? "#b777a321" : "#798daa19");
  halo.addColorStop(1, "#a090ab00");
  land.fillStyle = halo;
  land.fillRect(x - r, y - r, r * 2, r * 2);
}
for (let point = 0; point < 7000; point++) {
  const x = seeded() * mapWidth;
  const y = seeded() * mapHeight;
  const r = seeded() * 1.15;
  land.fillStyle = point % 7 ? "#dec3e829" : "#f1d2ed65";
  land.fillRect(x, y, r + .5, r + .5);
}
for (let patch = 0; patch < 75; patch++) {
  const x = 70 + seeded() * (mapWidth - 140);
  const y = 70 + seeded() * (mapHeight - 140);
  for (let leaf = 0; leaf < 8; leaf++) {
    const heading = seeded() * tau;
    const spread = 12 + seeded() * 38;
    const lx = x + Math.cos(heading) * spread;
    const ly = y + Math.sin(heading) * spread;
    const size = 2 + seeded() * 8;
    land.fillStyle = ["#9a81a76c", "#b8a0ca65", "#829cbc67", "#c89abb87"][leaf % 4];
    land.beginPath();
    land.ellipse(lx, ly, size, size * .29, heading, 0, tau);
    land.fill();
    if (leaf % 3 === 0) {
      land.fillStyle = "#ecd1b59c";
      land.fillRect(lx, ly, 2, 2);
    }
  }
}
land.strokeStyle = "#a990c27a";
land.lineWidth = 3;
land.strokeRect(12, 12, mapWidth - 24, mapHeight - 24);

function ellipse(x, y, rx, ry, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, tau);
  ctx.fill();
}

function drawMob(mob) {
  const { x, y, r, color, type } = mob;
  ellipse(x, y + r * .42, r * 1.18, r * .66, "#14122388");
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(mob.facing);
  const body = mob.flash > clock ? "#fff0de" : color;
  if (type === "wisp" || type === "monarch") {
    const flap = .83 + Math.sin(clock * 21 + mob.phase) * .17;
    ellipse(-r * .26, r * .61, r * .92, r * .52 * flap, "#9d75b6");
    ellipse(-r * .26, -r * .61, r * .92, r * .52 * flap, "#9d75b6");
    ellipse(-r * .5, r * .73, r * .42, r * .16 * flap, color);
    ellipse(-r * .5, -r * .73, r * .42, r * .16 * flap, color);
  } else {
    ctx.strokeStyle = "#dbc0d0";
    ctx.lineWidth = 2;
    for (const sign of [-1, 1]) {
      for (let leg = 0; leg < 3; leg++) {
        const lx = (leg - 1) * r * .47;
        ctx.beginPath();
        ctx.moveTo(lx, sign * r * .46);
        ctx.lineTo(lx - r * .13, sign * r * .95);
        ctx.lineTo(lx - r * .36, sign * r * 1.02);
        ctx.stroke();
      }
    }
  }
  ellipse(0, 0, r, r * .68, "#221c30");
  ellipse(0, 0, r * .88, r * .57, body);
  ellipse(-r * .28, -r * .14, r * .37, r * .14, "#ffffff57");
  ellipse(r * .53, r * .24, r * .085, r * .09, "#2d2238");
  ellipse(r * .53, -r * .24, r * .085, r * .09, "#2d2238");
  ctx.restore();
  if (mob.hp < mob.maxHp || type === "monarch") {
    ctx.fillStyle = "#171522";
    ctx.fillRect(x - r, y - r - 9, r * 2, 4);
    ctx.fillStyle = color;
    ctx.fillRect(x - r, y - r - 9, r * 2 * clamp(mob.hp / mob.maxHp, 0, 1), 4);
  }
  if (type === "monarch") {
    ctx.font = "600 11px system-ui";
    ctx.fillStyle = "#ffddad";
    ctx.textAlign = "center";
    ctx.fillText(mob.name, x, y - r - 15);
  }
}

function drawPlayer() {
  const { x, y } = player;
  const aura = ctx.createRadialGradient(x, y, 11, x, y, 150);
  aura.addColorStop(0, "#c8a9ff37");
  aura.addColorStop(.58, "#c8a9ff11");
  aura.addColorStop(1, "#c8a9ff00");
  ellipse(x, y, 150, 150, aura);
  ctx.beginPath();
  ctx.arc(x, y, orbitRadius, 0, tau);
  ctx.strokeStyle = "#dac3f84d";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ellipse(x, y + 9, 24, 16, "#190f2c88");
  for (let i = 0; i < 8; i++) {
    const a = i * tau / 8;
    ellipse(x + Math.cos(a) * 16, y + Math.sin(a) * 16, 8, 8, "#bc9de9");
  }
  ellipse(x, y, 17, 17, player.hurt > clock ? "#ffa9b2" : "#f6dcb1");
  ellipse(x + player.dx * 4 - 5, y + player.dy * 3 - 1, 1.8, 2.7, "#332641");
  ellipse(x + player.dx * 4 + 5, y + player.dy * 3 - 1, 1.8, 2.7, "#332641");
  ctx.beginPath();
  ctx.arc(x + player.dx * 3, y + 3 + player.dy * 2, 4, .14, Math.PI - .14);
  ctx.strokeStyle = "#5d3d53";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  orbit.forEach((petal, index) => {
    const theta = angle + index * tau / orbit.length;
    const ready = state === "ready";
    const px = ready ? x + Math.cos(theta) * 67 : petal.x;
    const py = ready ? y + Math.sin(theta) * 67 : petal.y;
    if (petal.cooldown > 0) {
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, tau);
      ctx.strokeStyle = petal.color + "72";
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      petalArt(ctx, px, py, 12, petal, theta);
    }
  });
}

function resize() {
  const bounds = arena.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  view.width = Math.max(1, bounds.width);
  view.height = Math.max(1, bounds.height);
  view.scale = clamp(Math.min(view.width / 750, view.height / 465), .65, 1.32);
  canvas.width = Math.round(view.width * dpr);
  canvas.height = Math.round(view.height * dpr);
}

function draw() {
  const { width, height, scale } = view;
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  ctx.fillStyle = "#171722";
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(scale, scale);
  const titleOffset = state === "ready" && width > 680 ? Math.min(width * .32, 340) / scale : 0;
  ctx.translate(-view.x - titleOffset, -view.y);
  ctx.drawImage(garden, 0, 0);
  for (const drop of drops) {
    ctx.globalAlpha = Math.min(1, drop.life / 3);
    ellipse(drop.x, drop.y, 10, 10, "#adf2d13d");
    ellipse(drop.x, drop.y, 4, 5, "#a9eecf");
  }
  ctx.globalAlpha = 1;
  mobs.forEach(drawMob);
  drawPlayer();
  for (const particle of particles) {
    ctx.globalAlpha = particle.life / particle.total;
    ellipse(particle.x, particle.y, 2.4, 2.4, particle.color);
  }
  ctx.restore();
  const vignette = ctx.createRadialGradient(width * .51, height * .48, Math.min(width, height) * .19, width * .51, height * .48, Math.hypot(width, height) / 2);
  vignette.addColorStop(0, "#14132000");
  vignette.addColorStop(1, "#13101a91");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
  if (touch.id !== null) {
    ellipse(touch.x, touch.y, 24, 24, "#e1c6ff32");
    ellipse(touch.x + touch.dx * .48, touch.y + touch.dy * .48, 10, 10, "#e6ceff9a");
  }
}

let previous = 0;
function frame(now) {
  const dt = Math.min((now - previous) / 1000, .035);
  previous = now;
  if (state === "playing") {
    clock += dt;
    update(dt);
  } else if (state === "ready" && !reducedMotion.matches) {
    angle += dt * .64;
  }
  draw();
  requestAnimationFrame(frame);
}

function togglePause() {
  if (state === "playing") setState("paused");
  else if (state === "paused") setState("playing");
}

byId("begin").addEventListener("click", () => state === "paused" ? togglePause() : start());
byId("restart").addEventListener("click", start);
byId("pause").addEventListener("click", togglePause);
byId("next").addEventListener("click", nextWave);
byId("heal").addEventListener("click", () => {
  if (state !== "over") {
    player.hp = 100;
    syncHealth();
  }
});
window.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (!event.repeat && /^[1-6]$/.test(key)) chooseSlot(Number(key) - 1);
  if (!event.repeat && (key === "p" || key === "escape")) togglePause();
  if (state !== "playing") return;
  if (key === " " && event.target instanceof HTMLElement &&
      event.target.matches("input, button:focus-visible")) return;
  if ([" ", "shift", "w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
    event.preventDefault();
    keys.add(key);
  }
});
window.addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));
window.addEventListener("blur", clearInput);
window.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "touch") document.documentElement.classList.add("touch");
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && state === "playing") setState("paused");
});

arena.addEventListener("pointerdown", (event) => {
  if (state !== "playing" || event.target !== canvas) return;
  const bounds = arena.getBoundingClientRect();
  if (event.pointerType === "mouse") {
    mouse.active = true;
    mouse.x = event.clientX - bounds.left;
    mouse.y = event.clientY - bounds.top;
    mouse.attack ||= event.button === 0;
    mouse.guard ||= event.button === 2;
    return;
  }
  if (touch.id !== null) return;
  canvas.setPointerCapture(event.pointerId);
  touch.id = event.pointerId;
  touch.x = event.clientX - bounds.left;
  touch.y = event.clientY - bounds.top;
});
arena.addEventListener("pointermove", (event) => {
  if (state !== "playing" || event.target !== canvas) return;
  const bounds = arena.getBoundingClientRect();
  const x = event.clientX - bounds.left;
  const y = event.clientY - bounds.top;
  if (event.pointerType === "mouse") {
    Object.assign(mouse, { active: true, x, y, attack: Boolean(event.buttons & 1), guard: Boolean(event.buttons & 2) });
  } else if (event.pointerId === touch.id) {
    touch.dx = clamp(x - touch.x, -55, 55);
    touch.dy = clamp(y - touch.y, -55, 55);
  }
});
arena.addEventListener("pointerleave", (event) => {
  if (event.pointerType === "mouse") mouse.active = false;
});
for (const type of ["pointerup", "pointercancel"]) {
  window.addEventListener(type, (event) => {
    if (event.pointerType === "mouse") {
      mouse.attack = Boolean(event.buttons & 1);
      mouse.guard = Boolean(event.buttons & 2);
    }
    if (event.pointerId === touch.id) {
      touch.id = null;
      touch.dx = touch.dy = 0;
    }
  });
}
arena.addEventListener("contextmenu", (event) => {
  if (state === "playing") event.preventDefault();
});
for (const [id, setHeld] of [
  ["attack-touch", (active) => { touchAttack = active; }],
  ["guard-touch", (active) => { touchGuard = active; }]
]) {
  const button = byId(id);
  button.addEventListener("pointerdown", (event) => {
    if (state !== "playing") return;
    button.setPointerCapture(event.pointerId);
    setHeld(true);
    button.classList.add("active");
  });
  button.addEventListener("lostpointercapture", () => {
    setHeld(false);
    button.classList.remove("active");
  });
}

reset();
equipped.forEach((_, index) => drawSlot(index));
syncSelection();
resize();
new ResizeObserver(resize).observe(arena);
requestAnimationFrame(frame);

'use strict';

/* ===== 조정값 (3단계 모바일 테스트에서 여기 숫자만 바꾸면 됨) ===== */
const CONFIG = {
  logicalWidth: 400,          // 화면 가로를 400 단위로 보고 그림(세로는 기기 비율대로)
  groundFromBottom: 0.19,     // 바닥선 위치: 화면 아래에서 17%

  gravity: 2800,              // 중력 (클수록 빨리 떨어짐)
  jumpVelocity: 960,          // 1단 점프 힘 → 최고 높이 ≈ v²/(2g) ≈ 165
  doubleJumpVelocity: 820,    // 2단 점프 힘
  maxJumps: 2,                // 2 = 2단 점프 허용
  jumpCutFactor: 1.0,         // 1보다 작게 하면 손을 빨리 떼면 낮게 뜀(지금은 꺼 둠)

  startSpeed: 290,            // 시작 속도 (단위/초)
  maxSpeed: 620,              // 최고 속도
  speedUpPerSec: 5,           // 초당 속도 증가량

  minGapTime: 0.95,           // 장애물 사이 최소 간격(초) — 짧을수록 어려움
  maxGapTime: 1.75,           // 장애물 사이 최대 간격(초)
  hardGapTime: 0.62,          // 최고 속도에서의 최소 간격
  doubleObstacleChance: 0.12, // 장애물 2개 연속(붙어서) 나올 확률(속도가 오르면 등장)
  itemChance: 0.6,            // 장애물 사이에 아이템이 나올 확률

  charHeight: 128,
  obstacleHeights: { gift: 62, house: 72, tree: 92 },
  itemHeight: 46,
  points: { bun: 10, popcorn: 20 },
  distancePerPoint: 40,       // 이만큼 달리면 1점

  bgHeightRatio: 0.50,        // 배경 마을 높이(화면 높이 대비)
  bgParallax: 0.3,            // 배경이 흐르는 속도(땅 대비)
  snowflakes: 55,
  jumpPose: false,            // char_red_jump.png / char_cream_jump.png 를 만들면 true
  debugHitbox: /[?&]debug/.test(location.search),
  autoPlay: /[?&]auto/.test(location.search),   // 테스트용: 자동 점프
};

const SKY_TOP = '#0d1124';
const SKY_BG = 'rgb(30,39,68)';   // bg_village.png 맨 윗줄 평균색

/* ===== 이미지 ===== */
const IMG_FILES = {
  bg: 'assets/bg_village.png',
  red: 'assets/char_red.png',
  cream: 'assets/char_cream.png',
  gift: 'assets/obs_gift.png',
  house: 'assets/obs_house.png',
  tree: 'assets/obs_tree.png',
  bun: 'assets/item_bun.png',
  popcorn: 'assets/item_popcorn.png',
};
if (CONFIG.jumpPose) {
  IMG_FILES.red_jump = 'assets/char_red_jump.png';
  IMG_FILES.cream_jump = 'assets/char_cream_jump.png';
}
const IMG = {};
function loadImages() {
  return Promise.all(Object.entries(IMG_FILES).map(([k, src]) => new Promise((res) => {
    const im = new Image();
    im.onload = () => { IMG[k] = im; res(); };
    im.onerror = () => { console.warn('이미지 없음:', src); res(); };
    im.src = src;
  })));
}

/* ===== 화면 ===== */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = CONFIG.logicalWidth, H = 800, groundY = 660, scale = 1;

function resize() {
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  scale = rect.width / W;
  H = rect.height / scale;
  groundY = H * (1 - CONFIG.groundFromBottom);
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  ctx.imageSmoothingQuality = 'high';
}
window.addEventListener('resize', resize);

/* ===== 상태 ===== */
const LS_KEY = 'xmasRunBest';
let best = +localStorage.getItem(LS_KEY) || 0;
let state = 'select';  // select | play | over
let charKey = 'red';
let player, obstacles, items, popups, snow;
let speed, distance, itemScore, score, nextSpawn, time, shake, deadTimer;

function sizeOf(key, h) {
  const im = IMG[key];
  return { w: im ? h * im.width / im.height : h, h };
}

function resetGame() {
  const s = sizeOf(charKey, CONFIG.charHeight);
  player = { x: W * 0.2, y: groundY, vy: 0, w: s.w, h: s.h, jumps: 0, onGround: true, squash: 0 };
  obstacles = []; items = []; popups = [];
  speed = CONFIG.startSpeed; distance = 0; itemScore = 0; score = 0; time = 0; shake = 0; deadTimer = 0;
  nextSpawn = W + 120;
}

function initSnow() {
  snow = Array.from({ length: CONFIG.snowflakes }, () => ({
    x: Math.random() * W, y: Math.random() * H,
    r: 0.8 + Math.random() * 2.2, v: 25 + Math.random() * 55, drift: Math.random() * Math.PI * 2,
  }));
}

/* ===== 입력 ===== */
function jump() {
  if (state !== 'play') return;
  if (player.jumps >= CONFIG.maxJumps) return;
  player.vy = -(player.jumps === 0 ? CONFIG.jumpVelocity : CONFIG.doubleJumpVelocity);
  player.jumps++;
  player.onGround = false;
  player.squash = -0.18;
}
function release() {
  if (state === 'play' && player.vy < 0) player.vy *= CONFIG.jumpCutFactor;
}
canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); jump(); });
canvas.addEventListener('pointerup', release);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); if (!e.repeat) jump(); }
});
window.addEventListener('keyup', (e) => { if (e.code === 'Space' || e.code === 'ArrowUp') release(); });
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());

/* ===== 생성 ===== */
const OBS_KEYS = ['gift', 'house', 'tree'];
const rand = (a, b) => a + Math.random() * (b - a);

function makeObstacle(x) {
  const key = OBS_KEYS[Math.floor(Math.random() * OBS_KEYS.length)];
  const s = sizeOf(key, CONFIG.obstacleHeights[key]);
  obstacles.push({ key, x, y: groundY, w: s.w, h: s.h });
  return s.w;
}

function spawn() {
  const t = Math.min(1, (speed - CONFIG.startSpeed) / (CONFIG.maxSpeed - CONFIG.startSpeed));
  const minGap = CONFIG.minGapTime + (CONFIG.hardGapTime - CONFIG.minGapTime) * t;
  const maxGap = CONFIG.maxGapTime + (CONFIG.hardGapTime + 0.5 - CONFIG.maxGapTime) * t;

  const x = W + 40;
  let w = makeObstacle(x);
  if (t > 0.25 && Math.random() < CONFIG.doubleObstacleChance) w += 4 + makeObstacle(x + w + 4);

  const gapPx = speed * rand(minGap, maxGap);
  if (Math.random() < CONFIG.itemChance) {
    const key = Math.random() < 0.65 ? 'bun' : 'popcorn';
    const s = sizeOf(key, CONFIG.itemHeight);
    const high = Math.random() < 0.5;
    items.push({
      key, x: x + w + gapPx * 0.5 - s.w / 2,
      y: high ? groundY - rand(120, 170) : groundY - 6, w: s.w, h: s.h, base: 0, phase: Math.random() * 6,
    });
  }
  nextSpawn = w + gapPx;
}

/* ===== 판정 ===== */
function playerBox() {
  const p = player;
  return { x: p.x - p.w * 0.3, y: p.y - p.h * 0.66, w: p.w * 0.6, h: p.h * 0.62 };
}
function obsBox(o) {
  return { x: o.x + o.w * 0.14, y: o.y - o.h * 0.82, w: o.w * 0.72, h: o.h * 0.8 };
}
function itemBox(it) {
  return { x: it.x - 6, y: it.y - it.h - 6, w: it.w + 12, h: it.h + 12 };
}
const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/* ===== 업데이트 ===== */
function update(dt) {
  time += dt;
  for (const f of snow) {
    f.y += f.v * dt; f.x += Math.sin(time * 1.2 + f.drift) * 12 * dt - (state === 'play' ? speed * 0.05 * dt : 0);
    if (f.y > H) { f.y = -4; f.x = Math.random() * W; }
    if (f.x < -5) f.x = W + 5;
  }
  if (shake > 0) shake = Math.max(0, shake - dt);

  if (state === 'over') {
    if (deadTimer > 0) {
      deadTimer -= dt;
      player.vy += CONFIG.gravity * dt; player.y = Math.min(groundY, player.y + player.vy * dt);
      if (deadTimer <= 0) showOver();
    }
    return;
  }
  if (state !== 'play') { distance += 60 * dt; return; }

  speed = Math.min(CONFIG.maxSpeed, speed + CONFIG.speedUpPerSec * dt);
  const dx = speed * dt;
  distance += dx;

  if (CONFIG.autoPlay && player.onGround) {
    const front = player.x + player.w * 0.3;
    if (obstacles.some((o) => o.x + o.w * 0.14 - front > 0 && o.x + o.w * 0.14 - front < speed * 0.16)) jump();
  }

  // 플레이어
  const p = player;
  p.vy += CONFIG.gravity * dt;
  p.y += p.vy * dt;
  if (p.y >= groundY) {
    if (!p.onGround) p.squash = 0.16;
    p.y = groundY; p.vy = 0; p.jumps = 0; p.onGround = true;
  }
  p.squash *= Math.pow(0.0015, dt);

  // 장애물·아이템 이동
  nextSpawn -= dx;
  if (nextSpawn <= 0) spawn();
  for (const o of obstacles) o.x -= dx;
  for (const it of items) it.x -= dx;
  obstacles = obstacles.filter((o) => o.x + o.w > -20);
  items = items.filter((it) => it.x + it.w > -20 && !it.taken);
  for (const pp of popups) { pp.y -= 50 * dt; pp.life -= dt; }
  popups = popups.filter((pp) => pp.life > 0);

  const pb = playerBox();
  for (const it of items) {
    const bob = Math.sin(time * 4 + it.phase) * 4;
    if (hit(pb, itemBox({ ...it, y: it.y + bob }))) {
      it.taken = true;
      itemScore += CONFIG.points[it.key];
      popups.push({ x: it.x + it.w / 2, y: it.y - it.h, text: '+' + CONFIG.points[it.key], life: 0.8 });
    }
  }
  for (const o of obstacles) {
    if (hit(pb, obsBox(o))) { die(); break; }
  }
  score = Math.floor(distance / CONFIG.distancePerPoint) + itemScore;
}

function die() {
  state = 'over';
  shake = 0.35;
  deadTimer = 0.7;
  player.vy = -500;
  if (navigator.vibrate) navigator.vibrate(120);
}

/* ===== 그리기 ===== */
function drawBackground() {
  const bg = IMG.bg;
  const bgH = H * CONFIG.bgHeightRatio;
  const bgTop = groundY + 6 - bgH;

  const g = ctx.createLinearGradient(0, 0, 0, bgTop + 2);
  g.addColorStop(0, SKY_TOP); g.addColorStop(1, SKY_BG);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, bgTop + 2);

  if (bg) {
    const bgW = bg.width * bgH / bg.height;
    const off = (distance * CONFIG.bgParallax) % (bgW * 2);
    for (let i = 0; i * bgW - off < W; i++) {
      const x = i * bgW - off;
      if (x + bgW < 0) continue;
      ctx.save();
      if (i % 2) { ctx.translate(x + bgW, bgTop); ctx.scale(-1, 1); ctx.drawImage(bg, 0, 0, bgW + 0.5, bgH); }
      else ctx.drawImage(bg, x, bgTop, bgW + 0.5, bgH);
      ctx.restore();
    }
    // 하늘과 배경 윗부분 이음새 부드럽게
    const f = ctx.createLinearGradient(0, bgTop, 0, bgTop + 26);
    f.addColorStop(0, SKY_BG); f.addColorStop(1, 'rgba(30,39,68,0)');
    ctx.fillStyle = f; ctx.fillRect(0, bgTop, W, 26);
  }

  // 눈 덮인 땅
  const gg = ctx.createLinearGradient(0, groundY, 0, H);
  gg.addColorStop(0, '#f6f9ff'); gg.addColorStop(0.25, '#e4ecf8'); gg.addColorStop(1, '#b9c7e0');
  ctx.fillStyle = gg;
  ctx.beginPath();
  ctx.moveTo(0, H);
  const wave = distance % 80;
  for (let x = -wave; x <= W + 80; x += 20) ctx.lineTo(x, groundY + Math.sin((x + distance) * 0.08) * 2.5);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();

  // 땅 위 흐르는 무늬(속도감)
  ctx.fillStyle = 'rgba(120,140,180,.25)';
  const step = 46, o2 = distance % step;
  for (let x = -o2; x < W; x += step) {
    ctx.fillRect(x, groundY + 22, 14, 3);
    ctx.fillRect(x + 23, groundY + 44, 9, 3);
  }
}

function drawSprite(key, x, yBottom, w, h) {
  const im = IMG[key];
  if (im) ctx.drawImage(im, x, yBottom - h, w, h);
}

function drawPlayer() {
  const p = player;
  const airborne = !p.onGround;
  const key = CONFIG.jumpPose && airborne && IMG[charKey + '_jump'] ? charKey + '_jump' : charKey;
  const run = state === 'play' && p.onGround;
  const bob = run ? Math.abs(Math.sin(time * 16)) * 4 : 0;
  const tilt = run ? Math.sin(time * 16) * 0.05 : airborne ? Math.max(-0.2, Math.min(0.2, p.vy / 4000)) : 0;
  const sx = 1 + p.squash * 0.6, sy = 1 - p.squash;

  // 그림자
  const hgt = Math.max(0, groundY - p.y);
  ctx.fillStyle = `rgba(40,50,90,${0.22 * Math.max(0.3, 1 - hgt / 220)})`;
  ctx.beginPath(); ctx.ellipse(p.x, groundY + 3, p.w * 0.36 * Math.max(0.5, 1 - hgt / 300), 5, 0, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  ctx.translate(p.x, p.y - bob);
  ctx.rotate(state === 'over' ? -0.4 : tilt);
  ctx.scale(sx, sy);
  const im = IMG[key];
  if (im) ctx.drawImage(im, -p.w / 2, -p.h, p.w, p.h);
  ctx.restore();
}

function drawHUD() {
  ctx.textBaseline = 'top';
  ctx.font = '800 26px -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillText(score, 19, 21);
  ctx.fillStyle = '#ffd479'; ctx.fillText(score, 18, 19);
  ctx.font = '600 14px -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillText('BEST ' + Math.max(best, score), W - 18, 24);
}

function drawDebug() {
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#0f0'; const b = playerBox(); ctx.strokeRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = '#f00'; for (const o of obstacles) { const r = obsBox(o); ctx.strokeRect(r.x, r.y, r.w, r.h); }
  ctx.strokeStyle = '#ff0'; for (const it of items) { const r = itemBox(it); ctx.strokeRect(r.x, r.y, r.w, r.h); }
  ctx.fillStyle = '#fff'; ctx.font = '12px monospace'; ctx.textAlign = 'left';
  ctx.fillText(`speed ${speed | 0}  H ${H | 0}`, 10, H - 20);
}

function draw() {
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * 10 * shake / 0.35, (Math.random() - 0.5) * 10 * shake / 0.35);
  drawBackground();

  if (state !== 'select') {
    for (const o of obstacles) drawSprite(o.key, o.x, o.y + 4, o.w, o.h);
    for (const it of items) {
      const bob = Math.sin(time * 4 + it.phase) * 4;
      drawSprite(it.key, it.x, it.y + bob, it.w, it.h);
    }
    drawPlayer();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '800 20px -apple-system, "Malgun Gothic", sans-serif';
    for (const pp of popups) {
      ctx.globalAlpha = Math.min(1, pp.life * 2);
      ctx.fillStyle = '#ffd479'; ctx.fillText(pp.text, pp.x, pp.y);
    }
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (const f of snow) { ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill(); }

  if (state !== 'select') drawHUD();
  if (CONFIG.debugHitbox && player && state !== 'select') drawDebug();
  ctx.restore();
}

/* ===== 화면 전환 ===== */
const $ = (id) => document.getElementById(id);
function startGame(key) {
  if (key) charKey = key;
  resetGame();
  state = 'play';
  $('screen-select').classList.add('hidden');
  $('screen-over').classList.add('hidden');
}
function showOver() {
  const isBest = score > best;
  if (isBest) { best = score; localStorage.setItem(LS_KEY, best); }
  $('final-score').textContent = score;
  $('final-best').innerHTML = isBest ? '<span class="newbest">최고 기록!</span>' : 'BEST ' + best;
  $('screen-over').classList.remove('hidden');
}
document.querySelectorAll('.char-btn').forEach((b) =>
  b.addEventListener('click', () => startGame(b.dataset.char)));
$('btn-retry').addEventListener('click', () => startGame());
$('btn-change').addEventListener('click', () => {
  state = 'select';
  $('screen-over').classList.add('hidden');
  $('screen-select').classList.remove('hidden');
});

/* ===== 루프 ===== */
let last = 0;
function loop(t) {
  const dt = Math.min(1 / 30, (t - last) / 1000 || 0);
  last = t;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}
document.addEventListener('visibilitychange', () => { last = performance.now(); });

resize();
initSnow();
resetGame();
loadImages().then(() => {
  resetGame();
  $('loading').classList.add('hidden');
  $('chars').classList.remove('hidden');
  requestAnimationFrame((t) => { last = t; loop(t); });
});

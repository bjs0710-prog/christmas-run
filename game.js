'use strict';

/* ===== 조정값 (3단계 모바일 테스트에서 여기 숫자만 바꾸면 됨) ===== */
const IS_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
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
  itemChance: 0.75,           // 장애물 사이에 아이템이 나올 확률
  itemWeights: { gift: 0.15, bun: 0.45, popcorn: 0.40 }, // 아이템 종류별 드랍 비율(선물은 드물게)

  charHeight: 128,
  obstacleHeights: { house: 72, tree: 92 },
  itemHeights: { gift: 54, bun: 46, popcorn: 48 },
  points: { gift: 30, bun: 20, popcorn: 10 },

  musicVolume: 0.5,           // 배경음악 크기 (0~1)
  sfxVolume: 0.8,             // 효과음 크기 (0~1)
  musicTempo: 104,            // 징글벨 시작 빠르기(BPM) — 선택·게임오버 화면도 이 빠르기
  shareUrl: 'https://bjs0710-prog.github.io/christmas-run/',   // 공유 버튼으로 보내는 주소
  rankingUrl: 'https://script.google.com/macros/s/AKfycbwOo5Lg3SbJydjBN0iT5PtqjP-OGlaMlOSTAnly_apUWpsCsAaA8nEDbIhAGFX_eeW_9A/exec',             // 구글 시트 Apps Script 웹 앱 주소(…/exec). 비워 두면 순위표 숨김
  musicTempoMax: 150,        // 최고 속도일 때 빠르기(약 1.45배). 게임 속도에 맞춰 부드럽게 올라감
  distancePerPoint: 40,       // 이만큼 달리면 1점

  bgHeightRatio: 0.50,        // 배경 마을 높이(화면 높이 대비)
  bgParallax: 0.3,            // 배경이 흐르는 속도(땅 대비)
  snowflakes: 55,
  jumpPose: false,            // char_red_jump.png / char_cream_jump.png 를 만들면 true
  // 테스트용 기능은 내 PC(localhost)에서만 켜짐 — 공개 주소에서는 ?debug, ?auto 무시
  debugHitbox: IS_LOCAL && /[?&]debug/.test(location.search),
  autoPlay: IS_LOCAL && /[?&]auto/.test(location.search),   // 테스트용: 자동 점프
};

const SKY_TOP = '#0d1124';
const SKY_BG = 'rgb(30,39,68)';   // bg_village.png 맨 윗줄 평균색

/* ===== 이미지 ===== */
const IMG_FILES = {
  bg: 'assets/bg_village.png',
  red: 'assets/char_red.png',
  cream: 'assets/char_cream.png',
  cream_run: 'assets/char_cream_run.png',   // 게임 중 Poley: 좌우반전(오른쪽 보고 달리기)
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
// 게임 중에 쓸 그림 (선택 화면은 원본 그대로)
const RUN_IMG = { red: 'red', cream: 'cream_run' };
const runKey = (k) => (IMG[RUN_IMG[k]] ? RUN_IMG[k] : k);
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
let best = 0;
try { best = +localStorage.getItem(LS_KEY) || 0; } catch (e) {}
let state = 'select';  // select | play | over
let charKey = 'red';
let player, obstacles, items, popups, snow;
let speed, distance, itemScore, score, nextSpawn, time, shake, deadTimer, reachedMax = false;

function sizeOf(key, h) {
  const im = IMG[key];
  return { w: im ? h * im.width / im.height : h, h };
}

function resetGame() {
  const s = sizeOf(runKey(charKey), CONFIG.charHeight);
  player = { x: W * 0.2, y: groundY, vy: 0, w: s.w, h: s.h, jumps: 0, onGround: true, squash: 0 };
  obstacles = []; items = []; popups = [];
  speed = CONFIG.startSpeed; distance = 0; itemScore = 0; score = 0; time = 0; shake = 0; deadTimer = 0; reachedMax = false;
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
  Sound.jump(player.jumps);
}
function release() {
  if (state === 'play' && player.vy < 0) player.vy *= CONFIG.jumpCutFactor;
}
canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); jump(); });
canvas.addEventListener('pointerup', release);
window.addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') return;   // 닉네임 입력 중에는 점프키 무시
  if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); if (!e.repeat) jump(); }
});
window.addEventListener('keyup', (e) => { if (e.code === 'Space' || e.code === 'ArrowUp') release(); });
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());

/* ===== 생성 ===== */
const OBS_KEYS = ['house', 'tree'];
function pickItem() {
  const wts = CONFIG.itemWeights;
  let r = Math.random() * Object.values(wts).reduce((a, b) => a + b, 0);
  for (const [k, v] of Object.entries(wts)) { if ((r -= v) < 0) return k; }
  return 'bun';
}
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
    const key = pickItem();
    const s = sizeOf(key, CONFIG.itemHeights[key]);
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
  if (!reachedMax && speed >= CONFIG.maxSpeed) {   // 최고 속도 도달 신호
    reachedMax = true;
    Sound.sparkle();
    popups.push({ x: W / 2, y: H * 0.3, text: 'MAX SPEED!', life: 1.6, big: true });
  }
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
  for (const pp of popups) { pp.y -= (pp.big ? 15 : 50) * dt; pp.life -= dt; }
  popups = popups.filter((pp) => pp.life > 0);

  const pb = playerBox();
  for (const it of items) {
    const bob = Math.sin(time * 4 + it.phase) * 4;
    if (hit(pb, itemBox({ ...it, y: it.y + bob }))) {
      it.taken = true;
      itemScore += CONFIG.points[it.key];
      if (it.key === 'gift') Sound.gift(); else Sound.crunch();
      popups.push({ x: it.x + it.w / 2, y: it.y - it.h, text: '+' + CONFIG.points[it.key], life: 0.8 });
    }
  }
  for (const o of obstacles) {
    if (hit(pb, obsBox(o))) { die(); break; }
  }
  score = Math.floor(distance / CONFIG.distancePerPoint) + itemScore;
}

// 배경음악 빠르기: 달리는 중에는 게임 속도 진행률만큼 시작→최고 빠르기, 그 밖에는 시작 빠르기
function musicTempoNow() {
  if (state !== 'play') return CONFIG.musicTempo;
  const t = Math.min(1, Math.max(0, (speed - CONFIG.startSpeed) / (CONFIG.maxSpeed - CONFIG.startSpeed)));
  return CONFIG.musicTempo + (CONFIG.musicTempoMax - CONFIG.musicTempo) * t;
}

function die() {
  state = 'over';
  Sound.over();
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
  const key = CONFIG.jumpPose && airborne && IMG[charKey + '_jump'] ? charKey + '_jump' : runKey(charKey);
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
  ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillText('BEST ' + Math.max(best, score), 19, 52);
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
      ctx.font = pp.big ? '400 34px "Lilita One", -apple-system, sans-serif' : '800 20px -apple-system, "Malgun Gothic", sans-serif';
      if (pp.big) { ctx.fillStyle = '#b3262e'; ctx.fillText(pp.text, pp.x, pp.y + 3); }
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

/* ===== 소리 (파일 없이 코드로 합성 → 저작권 걱정 없음) =====
 * 배경음악: 징글벨(1857년 작곡, 퍼블릭 도메인) 멜로디를 오르골 느낌으로 직접 연주
 * 효과음: 점프 '뽀용', 찐빵·팝콘 '콰삭', 선물 '반짝', 게임오버 */
const Sound = (() => {
  let ac = null, master, musicBus, sfxBus, musicTimer = null, musicOn = true;
  try { musicOn = localStorage.getItem('xmasRunSound') !== 'off'; } catch (e) {}
  let hiddenNow = false;

  // 소리 엔진 만들기(처음 한 번, 또는 휴대폰이 엔진을 못 쓰게 만들었을 때 새로)
  function build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    // 아이폰: 무음 스위치가 켜져 있어도 게임 소리가 나게(지원 기기에서만)
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    if (ac) { try { ac.close(); } catch (e) {} }
    ac = new AC();
    // 소리 엔진이 늦게 켜지면, 켜지는 순간부터 다음 음이 나오게 박자 시계를 맞춤
    ac.addEventListener('statechange', () => {
      if (ac.state === 'running' && musicTimer) nextTime = Math.max(nextTime, ac.currentTime + 0.1);
    });
    master = ac.createGain(); master.gain.value = musicOn && !hiddenNow ? 1 : 0; master.connect(ac.destination);
    musicBus = ac.createGain(); musicBus.gain.value = CONFIG.musicVolume * 0.35; musicBus.connect(master);
    sfxBus = ac.createGain(); sfxBus.gain.value = CONFIG.sfxVolume; sfxBus.connect(master);
    nextTime = ac.currentTime + 0.1;
    return true;
  }
  // 아이폰 소리 잠금 해제: 터치 순간에 아주 짧은 무음을 한 번 재생
  function unlock() {
    try {
      const b = ac.createBuffer(1, 1, 22050), s = ac.createBufferSource();
      s.buffer = b; s.connect(ac.destination); s.start(0);
    } catch (e) {}
  }
  let fixTimer = 0;
  // 터치할 때마다 불림: 엔진이 멈춰 있으면 되살리고, 그래도 안 되면 새로 만듦
  function init() {
    if (!ac && !build()) return false;
    if (ac.state !== 'running') {
      unlock();
      ac.resume().catch(() => {});
      // 공유 창·다른 앱에 다녀온 뒤 휴대폰이 엔진을 잠가 버리는 경우 대비
      clearTimeout(fixTimer);
      fixTimer = setTimeout(() => { if (ac.state !== 'running' && !hiddenNow) { build(); unlock(); ac.resume().catch(() => {}); } }, 600);
    }
    return true;
  }

  // 오르골·종소리 음색: 기본음 + 배음, 빠르게 사라짐
  function bell(freq, t, dur, vol, bus) {
    [[1, 1], [2, 0.35], [3, 0.12]].forEach(([m, g]) => {
      const o = ac.createOscillator(), v = ac.createGain();
      o.type = 'sine'; o.frequency.value = freq * m;
      v.gain.setValueAtTime(0, t);
      v.gain.linearRampToValueAtTime(vol * g, t + 0.01);
      v.gain.exponentialRampToValueAtTime(0.0001, t + dur * (m === 1 ? 1 : 0.5));
      o.connect(v).connect(bus); o.start(t); o.stop(t + dur + 0.05);
    });
  }

  // 징글벨 후렴: [음, 박자]
  const N = { C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99,
    C3: 130.81, D3: 146.83, F3: 174.61, G3: 196.0 };
  const A1 = [['E5',1],['E5',1],['E5',2], ['E5',1],['E5',1],['E5',2], ['E5',1],['G5',1],['C5',1.5],['D5',0.5], ['E5',4]];
  const B1 = [['F5',1],['F5',1],['F5',1.5],['F5',0.5], ['F5',1],['E5',1],['E5',1],['E5',0.5],['E5',0.5]];
  const MELODY = [...A1, ...B1, ['E5',1],['D5',1],['D5',1],['E5',1], ['D5',2],['G5',2],
                  ...A1, ...B1, ['G5',1],['G5',1],['F5',1],['D5',1], ['C5',4]];
  const BASS = ['C3','C3','C3','C3','F3','C3','D3','G3','C3','C3','C3','C3','F3','C3','G3','C3'];

  // 멜로디·베이스를 박자 위치(beat) 순서로 한 줄에 정리
  const EVENTS = [];
  { let b = 0; for (const [n, d] of MELODY) { EVENTS.push({ b, f: N[n], d, v: 0.5 }); b += d; } }
  BASS.forEach((n, i) => {
    EVENTS.push({ b: i * 4, f: N[n], d: 4, v: 0.32 });
    EVENTS.push({ b: i * 4 + 2, f: N[n] * 1.5, d: 2, v: 0.16 });
  });
  EVENTS.sort((a, b) => a.b - b.b);
  const LOOP_BEATS = BASS.length * 4 + 4;   // 한 바퀴 뒤 4박 쉬고 반복

  // 음을 1초 앞까지만 조금씩 예약 → 음 하나하나가 그 순간의 템포를 따라감
  // nextTime = 다음에 칠 음의 시각. 음을 하나 칠 때마다 '그 순간의 템포'로 다음 음까지 간격을 더함
  let idx = 0, loopBase = 0, nextTime = 0;
  function tick() {
    if (ac.state !== 'running' || hiddenNow) return;     // 소리 엔진이 켜질 때까지, 화면을 벗어난 동안은 쉼
    const now = ac.currentTime;
    if (nextTime < now - 0.2) nextTime = now + 0.05;      // 화면 전환 등으로 정말 늦었을 때만 지금부터 이어서
    const spb = 60 / musicTempoNow();
    const horizon = now + 0.5;                            // 0.5초 앞까지 예약
    while (nextTime <= horizon) {
      const e = EVENTS[idx];
      bell(e.f, nextTime, Math.max(0.45, e.d * spb * 1.4), e.v, musicBus);
      const beat = loopBase + e.b;
      if (++idx >= EVENTS.length) { idx = 0; loopBase += LOOP_BEATS; }
      nextTime += (loopBase + EVENTS[idx].b - beat) * spb;
    }
  }

  return {
    get on() { return musicOn; },
    startMusic() {
      if (!init() || musicTimer) return;
      idx = 0; loopBase = 0; nextTime = ac.currentTime + 0.1;
      musicTimer = setInterval(tick, 100);
      tick();
    },
    sparkle() {  // 최고 속도 도달: 높은 종소리가 빠르게 올라가는 반짝 아르페지오
      if (!ac || !musicOn) return;
      const t = ac.currentTime;
      [1046.5, 1318.5, 1568, 2093, 2637].forEach((f, i) => bell(f, t + i * 0.06, 0.7, 0.28, sfxBus));
      bell(3136, t + 0.32, 1.1, 0.18, sfxBus);
    },
    toggle() {
      musicOn = !musicOn;
      try { localStorage.setItem('xmasRunSound', musicOn ? 'on' : 'off'); } catch (e) {}
      if (init()) master.gain.setTargetAtTime(musicOn ? 1 : 0, ac.currentTime, 0.05);
      if (musicOn) this.startMusic();
      return musicOn;
    },
    // 화면을 벗어나면 엔진을 멈추지 않고 소리만 줄임(엔진을 멈추면 휴대폰에서 다시 안 켜지는 경우가 있음)
    pause(hidden) {
      hiddenNow = hidden;
      if (!ac) return;
      master.gain.setTargetAtTime(hidden || !musicOn ? 0 : 1, ac.currentTime, 0.03);
      if (!hidden) { nextTime = Math.max(nextTime, ac.currentTime + 0.1); if (ac.state !== 'running') ac.resume().catch(() => {}); }
    },

    jump(n) {  // 뽀용: 음이 통통 올라갔다 살짝 내려옴
      if (!ac || !musicOn) return;
      const t = ac.currentTime, base = n > 1 ? 700 : 480;
      const o = ac.createOscillator(), v = ac.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(base, t);
      o.frequency.exponentialRampToValueAtTime(base * 2.3, t + 0.09);
      o.frequency.exponentialRampToValueAtTime(base * 1.8, t + 0.2);
      v.gain.setValueAtTime(0.0001, t);
      v.gain.exponentialRampToValueAtTime(0.45, t + 0.015);
      v.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      o.connect(v).connect(sfxBus); o.start(t); o.stop(t + 0.26);
    },
    crunch() {  // 콰삭: 짧은 잡음 3번
      if (!ac || !musicOn) return;
      const t0 = ac.currentTime;
      [0, 0.055, 0.1].forEach((d, i) => {
        const len = 0.05, buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * len), ac.sampleRate);
        const data = buf.getChannelData(0);
        for (let k = 0; k < data.length; k++) data[k] = (Math.random() * 2 - 1) * (1 - k / data.length) ** 2;
        const src = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain();
        src.buffer = buf; f.type = 'bandpass'; f.frequency.value = 2600 - i * 500; f.Q.value = 0.9;
        v.gain.value = 0.9 - i * 0.22;
        src.connect(f).connect(v).connect(sfxBus); src.start(t0 + d);
      });
    },
    gift() {  // 반짝: 높은 종소리 두 번
      if (!ac || !musicOn) return;
      const t = ac.currentTime;
      bell(1318.5, t, 0.4, 0.35, sfxBus); bell(1975.5, t + 0.08, 0.5, 0.3, sfxBus);
    },
    over() {
      if (!ac || !musicOn) return;
      const t = ac.currentTime;
      [523.25, 440, 349.23].forEach((f, i) => bell(f, t + i * 0.13, 0.4, 0.35, sfxBus));
    },
  };
})();

/* ===== 화면 전환 ===== */
const $ = (id) => document.getElementById(id);
function updateSoundBtn() { $('btn-sound').textContent = Sound.on ? '♪ ON' : '♪ OFF'; }
$('btn-sound').addEventListener('click', (e) => { e.stopPropagation(); Sound.toggle(); updateSoundBtn(); });
updateSoundBtn();
// 시작 화면에서도 첫 터치 순간 캐럴 시작(휴대폰은 터치 전에는 소리를 못 냄)
// 아이폰은 touchend/click 순간에만 소리를 허용해서 여러 이벤트에 걸어 둠
['pointerup', 'touchend', 'click', 'keydown'].forEach((ev) =>
  document.addEventListener(ev, () => Sound.startMusic(), { passive: true }));

function startGame(key) {
  Sound.startMusic();
  if (key) charKey = key;
  resetGame();
  state = 'play';
  $('screen-select').classList.add('hidden');
  $('screen-over').classList.add('hidden');
}
function showOver() {
  const isBest = score > best;
  if (isBest) { best = score; try { localStorage.setItem(LS_KEY, best); } catch (e) {} }
  $('final-score').textContent = score;
  $('final-best').innerHTML = isBest ? '<span class="newbest">최고 기록!</span>' : 'BEST ' + best;
  $('screen-over').classList.remove('hidden');
  Ranking.onGameOver(score, charKey, time);
}

/* ===== 순위표 (구글 시트 Apps Script 웹 앱) ===== */
const Ranking = (() => {

  const NICK_KEY = 'xmasRunNick';
  let lastScore = 0, lastChar = 'red', lastTime = 0, sent = false;
  const box = $('rank-box'), form = $('rank-form'), nick = $('nick'), btn = $('rank-submit'),
    msg = $('rank-msg'), list = $('rank-list'), shareRow = $('share-row'), shareBtn = $('btn-share');
  try { nick.value = localStorage.getItem(NICK_KEY) || ''; } catch (e) {}

  function render(data, myName) {
    list.textContent = '';
    const top = (data && data.top) || [];
    if (!top.length) {
      const li = document.createElement('li'); li.className = 'empty'; li.textContent = '첫 번째 기록의 주인공이 되어 보세요!';
      list.appendChild(li); return;
    }
    const row = (rank, name, sc, me) => {
      const li = document.createElement('li'); if (me) li.className = 'me';
      [['n', rank], ['nm', name], ['sc', sc]].forEach(([c, t]) => {
        const s = document.createElement('span'); s.className = c; s.textContent = t; li.appendChild(s);
      });
      list.appendChild(li);
    };
    top.forEach((r, i) => row(i + 1, r.name, r.score, myName && r.name === myName));
    if (myName && data.rank && data.rank > top.length && data.mine) {
      const g = document.createElement('li'); g.className = 'gap'; g.textContent = '⋯'; list.appendChild(g);
      row(data.rank, data.mine.name, data.mine.score, true);
    }
  }

  async function call(method, body, name) {
    const q = name ? '?name=' + encodeURIComponent(name) : '';
    const res = await fetch(CONFIG.rankingUrl + q, method === 'POST' ? { method, body: JSON.stringify(body) } : {});
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  async function load() {
    msg.textContent = '순위 불러오는 중…';
    try {
      const my = nick.value.trim();
      const data = await call('GET', null, my);
      render(data, my);
      msg.textContent = data.total ? `지금까지 ${data.total}명 참여` : '';
    } catch (e) { msg.textContent = '순위를 불러오지 못했어요'; }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = nick.value.replace(/[<>"]/g, '').trim().slice(0, 8);
    if (!name) { msg.textContent = '닉네임을 입력해 주세요'; nick.focus(); return; }
    if (sent) return;
    sent = true; btn.disabled = true; nick.blur();
    msg.textContent = '등록 중…';
    try { localStorage.setItem(NICK_KEY, name); } catch (err) {}
    try {
      const data = await call('POST', { name, score: lastScore, char: lastChar, time: Math.round(lastTime * 10) / 10 });
      if (data.error === 'rejected') { msg.textContent = '이 기록은 확인되지 않아 등록되지 않았어요'; btn.textContent = '등록 불가'; return; }
      if (!data.ok) throw new Error(data.error || 'fail');
      render(data, name);
      msg.textContent = `${name}님 최고 기록 ${data.mine ? data.mine.score : lastScore}점 · ${data.rank}위 / ${data.total}명`;
      btn.textContent = '등록 완료';
      form.classList.add('hidden'); shareRow.classList.remove('hidden');
    } catch (err) {
      sent = false; btn.disabled = false;
      msg.textContent = '등록에 실패했어요. 다시 눌러 주세요';
    }
  });

  // 공유: 휴대폰 공유 창(카톡·메시지 등)을 띄우고, 안 되면 링크 복사
  shareBtn.addEventListener('click', async () => {
    const url = CONFIG.shareUrl;
    const text = `🎄 HOLY POLEY 폴리폴짝 RUN에서 ${lastScore}점! 나를 이겨 볼래?`;
    if (navigator.share) {
      try { await navigator.share({ title: 'HOLY POLEY 폴리폴짝 RUN', text, url }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const all = text + '\n' + url;
    let ok = false;
    try { await navigator.clipboard.writeText(all); ok = true; } catch (e) {
      const ta = document.createElement('textarea'); ta.value = all; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (e2) {}
      ta.remove();
    }
    msg.textContent = ok ? '링크를 복사했어요! 친구에게 붙여 넣어 보내 주세요' : '이 주소를 복사해 보내 주세요: ' + url;
  });

  return {
    onGameOver(sc, ch, t) {
      if (!CONFIG.rankingUrl) return;         // 주소가 없으면 순위표를 숨김
      lastScore = sc; lastChar = ch; lastTime = t; sent = false;
      btn.disabled = false; btn.textContent = '순위 등록';
      form.classList.remove('hidden'); shareRow.classList.add('hidden');
      box.classList.remove('hidden');
      load();
    },
  };
})();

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
document.addEventListener('visibilitychange', () => { last = performance.now(); Sound.pause(document.hidden); });

resize();
initSnow();
resetGame();
loadImages().then(() => {
  resetGame();
  $('loading').classList.add('hidden');
  $('chars').classList.remove('hidden');
  requestAnimationFrame((t) => { last = t; loop(t); });
});

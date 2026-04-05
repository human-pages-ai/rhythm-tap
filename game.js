const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');

let W, H, cx, cy, hitRadius;
function resize() {
  W = canvas.width = innerWidth;
  H = canvas.height = innerHeight;
  cx = W / 2;
  cy = H / 2;
  hitRadius = Math.min(W, H) * 0.35;
}
resize();
addEventListener('resize', resize);

const COLORS = ['#0ff', '#f0f', '#ff0', '#0f0'];
const PERFECT_DIST = 20, GOOD_DIST = 50;
const COMBO_THRESHOLDS = [5, 15, 30];

let state = 'start'; // start | play | over
let score, combo, maxCombo, hp, elapsed, spawnTimer, nextPattern;
let perfects, goods, misses, colorIdx;
let circles, particles, feedbacks;
let highScore = +(localStorage.getItem('beatTapHigh') || 0);
let comboPulse = 0;

function init() {
  score = 0; combo = 0; maxCombo = 0; hp = 5; elapsed = 0;
  spawnTimer = 0; perfects = 0; goods = 0; misses = 0; colorIdx = 0;
  circles = []; particles = []; feedbacks = []; nextPattern = null;
  schedulePattern();
}

// --- Pattern generator ---
function schedulePattern() {
  const types = ['single', 'single', 'double', 'triple', 'burst'];
  const type = types[Math.random() * types.length | 0];
  const count = type === 'single' ? 1 : type === 'double' ? 2 : type === 'triple' ? 3 : 4 + (Math.random() * 3 | 0);
  const gap = type === 'burst' ? 0.12 : 0.25;
  nextPattern = { count, gap, queued: 0, timer: 0 };
}

function spawnRate() {
  return 1 + Math.min(2, elapsed / 60) * 2; // 1/s -> 3/s over 60s
}

function spawnCircle() {
  const speed = 80 + Math.random() * 60 + Math.min(40, elapsed * 0.5);
  circles.push({ r: 0, speed, color: COLORS[colorIdx++ % COLORS.length], hit: false, missed: false });
}

// --- Combo multiplier ---
function getMultiplier() {
  if (combo >= 30) return 4;
  if (combo >= 15) return 3;
  if (combo >= 5) return 2;
  return 1;
}

// --- Particles ---
function emitParticles(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const angle = Math.PI * 2 * i / count;
    const speed = 100 + Math.random() * 150;
    particles.push({
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      life: 0.6, maxLife: 0.6, color, size: 2 + Math.random() * 3
    });
  }
}

function addFeedback(text, color) {
  feedbacks.push({ text, color, y: cy - hitRadius - 40, life: 0.8, maxLife: 0.8 });
}

// --- Input ---
function handleTap() {
  if (state === 'start') { state = 'play'; init(); return; }
  if (state === 'over') { state = 'start'; return; }
  if (state !== 'play') return;

  // Find frontmost (largest radius) non-hit circle
  let best = null, bestR = -1;
  for (const c of circles) {
    if (!c.hit && !c.missed && c.r > bestR) { best = c; bestR = c.r; }
  }
  if (!best) return;

  const dist = Math.abs(best.r - hitRadius);
  best.hit = true;

  if (dist <= PERFECT_DIST) {
    score += 100 * getMultiplier();
    combo++;
    perfects++;
    hp = Math.min(5, hp + 0.5);
    comboPulse = 0.3;
    emitParticles(cx, cy - hitRadius, '#ffd700', 20);
    addFeedback('PERFECT', '#ffd700');
  } else if (dist <= GOOD_DIST) {
    score += 50 * getMultiplier();
    combo++;
    goods++;
    comboPulse = 0.2;
    emitParticles(cx, cy - hitRadius, '#fff', 8);
    addFeedback('GOOD', '#fff');
  } else {
    combo = 0;
    misses++;
    hp--;
    addFeedback('MISS', '#f44');
  }
  if (combo > maxCombo) maxCombo = combo;
  if (hp <= 0) gameOver();
}

function gameOver() {
  state = 'over';
  if (score > highScore) { highScore = score; localStorage.setItem('beatTapHigh', highScore); }
}

addEventListener('pointerdown', handleTap);
addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); handleTap(); } });

// --- Update ---
function update(dt) {
  if (state !== 'play') return;
  elapsed += dt;
  comboPulse = Math.max(0, comboPulse - dt);

  // Pattern spawning
  const rate = spawnRate();
  spawnTimer += dt;
  const interval = 1 / rate;

  if (nextPattern) {
    nextPattern.timer += dt;
    while (nextPattern.timer >= nextPattern.gap && nextPattern.queued < nextPattern.count) {
      spawnCircle();
      nextPattern.queued++;
      nextPattern.timer -= nextPattern.gap;
    }
    if (nextPattern.queued >= nextPattern.count) {
      spawnTimer = 0;
      schedulePattern();
      // Delay next pattern by base interval
      nextPattern.timer = -interval + nextPattern.gap;
    }
  }

  // Update circles
  for (const c of circles) {
    if (!c.hit && !c.missed) c.r += c.speed * dt;
    // Mark missed if passed hit ring by GOOD_DIST and not hit
    if (!c.hit && !c.missed && c.r > hitRadius + GOOD_DIST) {
      c.missed = true;
      combo = 0;
      misses++;
      hp--;
      feedbacks.push({ text: 'X', color: '#f44', y: cy - hitRadius - 40, life: 0.6, maxLife: 0.6 });
      if (hp <= 0) gameOver();
    }
  }
  // Remove circles that are done (hit/missed and faded, or way off screen)
  circles = circles.filter(c => {
    if (c.hit || c.missed) return c.r < hitRadius + 150;
    return c.r < Math.max(W, H);
  });

  // Update particles
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  particles = particles.filter(p => p.life > 0);

  // Update feedbacks
  for (const f of feedbacks) {
    f.y -= 40 * dt;
    f.life -= dt;
  }
  feedbacks = feedbacks.filter(f => f.life > 0);
}

// --- Draw ---
function draw() {
  ctx.clearRect(0, 0, W, H);

  if (state === 'start') {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText('BEAT TAP', cx, cy - 40);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#888';
    ctx.fillText('Tap or press Space to start', cx, cy + 20);
    if (highScore > 0) {
      ctx.fillStyle = '#666';
      ctx.fillText('High Score: ' + highScore, cx, cy + 60);
    }
    return;
  }

  if (state === 'over') {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 48px sans-serif';
    ctx.fillText('GAME OVER', cx, cy - 80);
    ctx.font = 'bold 36px sans-serif';
    ctx.fillStyle = '#ffd700';
    ctx.fillText(score, cx, cy - 20);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#aaa';
    ctx.fillText('Max Combo: ' + maxCombo, cx, cy + 30);
    ctx.fillText('Perfect: ' + perfects + '  Good: ' + goods + '  Miss: ' + misses, cx, cy + 65);
    ctx.fillStyle = '#666';
    ctx.fillText('High Score: ' + highScore, cx, cy + 105);
    ctx.fillStyle = '#555';
    ctx.fillText('Tap to continue', cx, cy + 155);
    return;
  }

  // Hit ring
  ctx.beginPath();
  ctx.arc(cx, cy, hitRadius, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.15)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Circles
  for (const c of circles) {
    if (c.hit || c.missed) continue;
    ctx.beginPath();
    ctx.arc(cx, cy, c.r, 0, Math.PI * 2);
    ctx.strokeStyle = c.color;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Hit feedback rings
  for (const c of circles) {
    if (!c.hit) continue;
    ctx.beginPath();
    ctx.arc(cx, cy, c.r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,215,0,0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Particles
  for (const p of particles) {
    const alpha = p.life / p.maxLife;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  // Feedbacks
  ctx.textAlign = 'center';
  for (const f of feedbacks) {
    const alpha = f.life / f.maxLife;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = f.color;
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(f.text, cx, f.y);
  }
  ctx.globalAlpha = 1;

  // HUD - Score
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText(score, cx, 50);

  // Combo
  if (combo > 0) {
    const scale = 1 + comboPulse * 0.5;
    ctx.save();
    ctx.translate(cx, 90);
    ctx.scale(scale, scale);
    const mult = getMultiplier();
    ctx.fillStyle = mult >= 4 ? '#ffd700' : mult >= 3 ? '#f0f' : mult >= 2 ? '#0ff' : '#fff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(combo + ' COMBO  x' + mult, 0, 0);
    ctx.restore();
  }

  // HP bar
  const barW = 200, barH = 10, barX = cx - barW / 2, barY = H - 40;
  ctx.fillStyle = '#333';
  ctx.fillRect(barX, barY, barW, barH);
  const hpFrac = Math.max(0, hp) / 5;
  ctx.fillStyle = hpFrac > 0.4 ? '#0f0' : hpFrac > 0.2 ? '#ff0' : '#f00';
  ctx.fillRect(barX, barY, barW * hpFrac, barH);
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 1;
  ctx.strokeRect(barX, barY, barW, barH);
  ctx.fillStyle = '#888';
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HP', cx, barY - 4);
}

// --- Loop ---
let lastTime = 0;
function loop(ts) {
  const dt = Math.min(0.05, (ts - lastTime) / 1000);
  lastTime = ts;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(ts => { lastTime = ts; loop(ts); });

'use strict';
/*
 * Fly 瘋狂聖誕老公公 + 玩家短暫加速
 * 由 phone-controller.js 自動載入，不用改 index.html。
 * - 飛行中定期出現：聖誕老公公駕馴鹿雪橇追蹤玩家，丟禮物盒攻擊，
 *   砸中搖晃、短暫減速並計數，不直接墜毀；追一段時間後離開。
 * - 玩家加速：R 鍵 / 畫面按鈕 / 手機搖桿，持續 3 秒、冷卻 8 秒。
 * 起飛、降落與任務結算優先：地面或非飛行階段不出現、不攻擊。
 */
(function () {
  if (window.__flySantaLoaded) return;
  window.__flySantaLoaded = true;

  var BOOST_MS = 3000;
  var BOOST_COOLDOWN_MS = 8000;
  var SANTA_ACTIVE_MS = 30000;
  var GIFT_INTERVAL_MS = 2200;
  var HIT_DIST_WORLD = 2.6; // 26 m，禮物盒砸中判定
  var GRAVITY_WORLD = 0.98; // 9.8 m/s^2 * 0.1 世界單位

  var boostUntil = 0;
  var boostReadyAt = 0;
  var baseFov = null;
  var santa = null;       // THREE.Group
  var santaUntil = 0;
  var nextSantaAt = Date.now() + 25000; // 起飛後約 25 秒第一次出現
  var nextGiftAt = 0;
  var gifts = [];
  var hitCount = 0;
  var shakeUntil = 0;
  var lastFrameAt = performance.now();

  // ---------- UI ----------
  var style = document.createElement('style');
  style.textContent =
    '#flyBoostBtn{position:fixed;right:14px;top:112px;z-index:35;padding:10px 14px;border-radius:999px;' +
    'border:1px solid rgba(251,146,60,.8);background:rgba(2,6,23,.85);color:#fed7aa;font:600 14px system-ui;' +
    'cursor:pointer;box-shadow:0 4px 18px rgba(0,0,0,.35)}' +
    '#flyBoostBtn:disabled{opacity:.45;cursor:default}' +
    '#flySantaMsg{position:fixed;left:50%;top:206px;transform:translateX(-50%);z-index:35;max-width:calc(100vw - 24px);text-align:center;display:none;' +
    'padding:10px 20px;border-radius:999px;background:rgba(69,10,10,.88);color:#fecaca;' +
    'font:700 18px system-ui;border:1px solid rgba(248,113,113,.8)}' +
    '#flyBoostFx{position:fixed;inset:0;z-index:33;pointer-events:none;display:none}';
  document.head.appendChild(style);

  var btn = document.createElement('button');
  btn.id = 'flyBoostBtn';
  btn.type = 'button';
  btn.textContent = '🚀 加速 (R)';
  document.body.appendChild(btn);

  var msg = document.createElement('div');
  msg.id = 'flySantaMsg';
  document.body.appendChild(msg);

  var canvas = document.createElement('canvas');
  canvas.id = 'flyBoostFx';
  document.body.appendChild(canvas);
  var ctx = canvas.getContext('2d');

  var msgTimer = null;
  function showMsg(text, ms) {
    msg.textContent = text;
    msg.style.display = 'block';
    if (msgTimer) clearTimeout(msgTimer);
    msgTimer = setTimeout(function () { msg.style.display = 'none'; }, ms || 2400);
  }

  function gameState() { return window.__flyState || null; }
  function flying(gs) { return !!(gs && gs.pos && gs.phase === 'FLIGHT' && !gs.onGround); }

  // ---------- 玩家短暫加速 ----------
  function boost() {
    var now = Date.now();
    if (now < boostUntil) return false;
    if (now < boostReadyAt) {
      showMsg('🚀 加速冷卻中，還要 ' + Math.ceil((boostReadyAt - now) / 1000) + ' 秒');
      return false;
    }
    var gs = gameState();
    if (!flying(gs)) { showMsg('起飛後才能加速'); return false; }
    boostUntil = now + BOOST_MS;
    boostReadyAt = boostUntil + BOOST_COOLDOWN_MS;
    showMsg('🚀 加速！甩開聖誕老公公！', 1400);
    updateBtn();
    return true;
  }

  function updateBtn() {
    var now = Date.now();
    if (now < boostUntil) {
      btn.disabled = true;
      btn.textContent = '🚀 加速中 ' + Math.ceil((boostUntil - now) / 1000) + ' 秒';
    } else if (now < boostReadyAt) {
      btn.disabled = true;
      btn.textContent = '🚀 冷卻 ' + Math.ceil((boostReadyAt - now) / 1000) + ' 秒';
    } else {
      btn.disabled = false;
      btn.textContent = '🚀 加速 (R)';
    }
  }
  setInterval(updateBtn, 250);

  btn.addEventListener('click', boost);
  window.addEventListener('keydown', function (e) {
    if (e.code === 'KeyR' && !e.repeat) boost();
  });

  function drawBoostFx(now) {
    if (now >= boostUntil) { canvas.style.display = 'none'; return; }
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.style.display = 'block';
    var cx = canvas.width / 2, cy = canvas.height / 2;
    var maxR = Math.max(canvas.width, canvas.height) * 0.62;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = 'rgba(254,215,170,0.55)';
    ctx.lineWidth = 2;
    for (var s = 0; s < 36; s++) {
      var a = (s / 36) * Math.PI * 2 + now * 0.0006;
      var inner = maxR * (0.42 + ((s * 29) % 10) / 40);
      var outer = inner + maxR * 0.22;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.stroke();
    }
  }

  // ---------- 聖誕老公公雪橇模型（程序化） ----------
  function mat(color) { return new THREE.MeshLambertMaterial({ color: color }); }
  function box(w, h, d, color, x, y, z) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
    m.position.set(x || 0, y || 0, z || 0);
    return m;
  }
  function ball(r, color, x, y, z) {
    var m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat(color));
    m.position.set(x || 0, y || 0, z || 0);
    return m;
  }

  function buildSanta() {
    var g = new THREE.Group();
    // 雪橇：紅色車身 + 金色滑軌（前進方向 -Z）
    g.add(box(1.6, 0.7, 2.6, 0xb91c1c, 0, 0, 0.4));
    g.add(box(1.8, 0.18, 3.0, 0xf59e0b, 0, -0.55, 0.4));
    g.add(box(0.14, 0.5, 3.2, 0xfbbf24, -0.85, -0.85, 0.4));
    g.add(box(0.14, 0.5, 3.2, 0xfbbf24, 0.85, -0.85, 0.4));
    // 禮物堆
    g.add(box(0.8, 0.8, 0.8, 0x16a34a, -0.35, 0.75, 1.1));
    g.add(box(0.7, 0.7, 0.7, 0x2563eb, 0.4, 0.7, 1.15));
    g.add(box(0.6, 0.6, 0.6, 0xeab308, 0, 1.3, 1.1));
    // 聖誕老公公：紅身、白鬍、紅帽
    g.add(ball(0.62, 0xdc2626, 0, 0.85, 0.1));
    g.add(ball(0.42, 0xfcd7b0, 0, 1.65, 0.05));
    g.add(ball(0.4, 0xffffff, 0, 1.35, -0.22));
    var hat = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 12), mat(0xdc2626));
    hat.position.set(0, 2.25, 0.1);
    hat.rotation.x = 0.35;
    g.add(hat);
    g.add(ball(0.16, 0xffffff, 0, 2.62, 0.28));
    // 手臂（丟禮物的姿勢）
    var armL = box(0.22, 0.22, 1.0, 0xdc2626, -0.75, 1.25, -0.35);
    armL.rotation.x = -0.7;
    g.add(armL);
    var armR = box(0.22, 0.22, 1.0, 0xdc2626, 0.75, 1.45, -0.35);
    armR.rotation.x = -1.5;
    g.add(armR);
    // 兩隻馴鹿
    [-0.85, 0.85].forEach(function (x) {
      var deer = new THREE.Group();
      deer.add(box(0.55, 0.65, 1.5, 0x92400e, 0, 0, 0));
      deer.add(box(0.42, 0.5, 0.75, 0xb45309, 0, 0.55, -0.95));
      deer.add(ball(0.14, 0xef4444, 0, 0.48, -1.38)); // 紅鼻子
      deer.add(box(0.08, 0.7, 0.08, 0xd6b48a, -0.3, 1.15, -0.85));
      deer.add(box(0.08, 0.7, 0.08, 0xd6b48a, 0.3, 1.15, -0.85));
      [[-0.2, -0.55], [0.2, -0.55], [-0.2, 0.55], [0.2, 0.55]].forEach(function (leg) {
        deer.add(box(0.14, 0.9, 0.14, 0x78350f, leg[0], -0.75, leg[1]));
      });
      deer.position.set(x, 0.15, -3.1);
      g.add(deer);
    });
    g.scale.setScalar(1.6);
    return g;
  }

  function buildGift() {
    var colors = [0x16a34a, 0x2563eb, 0xeab308, 0xec4899, 0x9333ea];
    var c = colors[Math.floor(Math.random() * colors.length)];
    var g = new THREE.Group();
    g.add(box(0.85, 0.85, 0.85, c, 0, 0, 0));
    g.add(box(0.92, 0.2, 0.24, 0xfacc15, 0, 0, 0));
    g.add(box(0.24, 0.2, 0.92, 0xfacc15, 0, 0, 0));
    return g;
  }

  // 禮物初速：朝玩家預測位置拋出（純函式，供測試）
  function giftVelocity(from, target, targetVel, flightSec) {
    var px = target.x + targetVel.x * flightSec;
    var py = target.y + targetVel.y * flightSec;
    var pz = target.z + targetVel.z * flightSec;
    return {
      x: (px - from.x) / flightSec,
      y: (py - from.y) / flightSec + 0.5 * GRAVITY_WORLD * flightSec,
      z: (pz - from.z) / flightSec
    };
  }
  function stepGift(gift, dt) {
    gift.vel.y -= GRAVITY_WORLD * dt;
    gift.pos.x += gift.vel.x * dt;
    gift.pos.y += gift.vel.y * dt;
    gift.pos.z += gift.vel.z * dt;
    return gift.pos;
  }

  function spawnSanta(gs) {
    var game = window.__flyGame;
    if (!game || !game.scene || typeof THREE === 'undefined') return false;
    if (!santa) santa = buildSanta();
    if (!santa.parent) game.scene.add(santa);
    // 從玩家後上方出現
    var back = 55;
    santa.position.set(
      gs.pos.x - Math.sin(gs.heading) * back + 18,
      gs.pos.y + 9,
      gs.pos.z + Math.cos(gs.heading) * back
    );
    santa.visible = true;
    santaUntil = Date.now() + SANTA_ACTIVE_MS;
    nextGiftAt = Date.now() + 1200;
    showMsg('🎅 瘋狂聖誕老公公來了！小心禮物攻擊，按 R 加速閃避！', 3200);
    return true;
  }

  function despawnSanta() {
    if (santa) santa.visible = false;
    gifts.forEach(function (gift) {
      if (gift.mesh && gift.mesh.parent) gift.mesh.parent.remove(gift.mesh);
    });
    gifts = [];
    santaUntil = 0;
    nextSantaAt = Date.now() + 45000 + Math.random() * 30000;
  }

  function throwGift(gs) {
    var game = window.__flyGame;
    if (!game || !game.scene || !santa) return;
    var speedWorld = (gs.speed || 0) * 0.514444 * 0.1; // kt -> m/s -> 世界單位/秒
    var targetVel = {
      x: Math.sin(gs.heading) * speedWorld,
      y: (gs.verticalSpeedMs || 0) * 0.1,
      z: -Math.cos(gs.heading) * speedWorld
    };
    var from = { x: santa.position.x, y: santa.position.y + 2.5, z: santa.position.z };
    var dist = Math.hypot(gs.pos.x - from.x, gs.pos.z - from.z);
    var flightSec = Math.max(0.9, Math.min(2.6, dist / 26));
    var vel = giftVelocity(from, gs.pos, targetVel, flightSec);
    // 瘋狂但不百發百中：加一點隨機偏差，玩家加速/轉向能閃開
    vel.x += (Math.random() - 0.5) * 2.4;
    vel.y += (Math.random() - 0.5) * 1.2;
    vel.z += (Math.random() - 0.5) * 2.4;
    var mesh = buildGift();
    mesh.position.set(from.x, from.y, from.z);
    game.scene.add(mesh);
    gifts.push({ mesh: mesh, pos: { x: from.x, y: from.y, z: from.z }, vel: vel, bornAt: Date.now() });
  }

  function onGiftHit(gs) {
    hitCount += 1;
    shakeUntil = Date.now() + 1400;
    gs.speed = Math.max(35, (gs.speed || 0) * 0.88); // 短暫減速，不直接墜毀
    gs.roll += (Math.random() > 0.5 ? 1 : -1) * 0.22;
    gs.pitch += (Math.random() - 0.5) * 0.1;
    showMsg('🎁 被禮物砸中了！（第 ' + hitCount + ' 次）飛機搖晃減速，按 R 加速甩開他！', 2800);
  }

  // ---------- 主迴圈 ----------
  function frame() {
    requestAnimationFrame(frame);
    var nowMs = performance.now();
    var rawDt = Math.min(0.05, (nowMs - lastFrameAt) / 1000);
    lastFrameAt = nowMs;
    var gs = gameState();
    var now = Date.now();
    drawBoostFx(now);
    if (!gs || !gs.pos) return;

    var dt = rawDt * Math.min(gs.simSpeed || 1, 3);

    // 加速效果：持續推速度 + FOV 速度感
    var game = window.__flyGame;
    if (now < boostUntil && flying(gs)) {
      gs.speed = Math.min(280, (gs.speed || 0) + 22 * dt);
      if (game && game.camera) {
        if (baseFov === null) baseFov = game.camera.fov;
        game.camera.fov = baseFov + 9;
        game.camera.updateProjectionMatrix();
      }
    } else if (baseFov !== null && game && game.camera) {
      game.camera.fov = baseFov;
      game.camera.updateProjectionMatrix();
      baseFov = null;
    }

    // 被砸中後搖晃
    if (now < shakeUntil && flying(gs)) {
      gs.roll += Math.sin(now * 0.045) * 0.35 * dt;
      gs.pitch += Math.cos(now * 0.038) * 0.18 * dt;
    }

    // 聖誕老公公出現 / 離開（地面與非飛行不出現，任務結算優先）
    if (!flying(gs)) {
      if (santa && santa.visible) despawnSanta();
      return;
    }
    if ((!santa || !santa.visible) && now >= nextSantaAt) spawnSanta(gs);
    if (!santa || !santa.visible) return;
    if (now >= santaUntil) {
      showMsg('🎅 聖誕老公公飛走了…小心他還會回來！', 2400);
      despawnSanta();
      return;
    }

    // 追蹤：保持在玩家後側方繞圈，朝向玩家
    var orbit = now * 0.00035;
    var targetX = gs.pos.x + Math.sin(orbit) * 42 - Math.sin(gs.heading) * 18;
    var targetY = gs.pos.y + 7 + Math.sin(now * 0.002) * 2.2;
    var targetZ = gs.pos.z + Math.cos(orbit) * 42 + Math.cos(gs.heading) * 18;
    var chase = Math.min(1, dt * 0.9);
    santa.position.x += (targetX - santa.position.x) * chase;
    santa.position.y += (targetY - santa.position.y) * chase;
    santa.position.z += (targetZ - santa.position.z) * chase;
    santa.lookAt(gs.pos.x, gs.pos.y, gs.pos.z);
    santa.rotation.z += Math.sin(now * 0.004) * 0.14; // 瘋狂搖擺

    // 丟禮物
    if (now >= nextGiftAt) {
      throwGift(gs);
      nextGiftAt = now + GIFT_INTERVAL_MS;
    }
    for (var i = gifts.length - 1; i >= 0; i--) {
      var gift = gifts[i];
      stepGift(gift, dt);
      gift.mesh.position.set(gift.pos.x, gift.pos.y, gift.pos.z);
      gift.mesh.rotation.x += dt * 5;
      gift.mesh.rotation.z += dt * 4;
      var d = Math.hypot(gift.pos.x - gs.pos.x, gift.pos.y - gs.pos.y, gift.pos.z - gs.pos.z);
      var expired = now - gift.bornAt > 6000;
      if (d <= HIT_DIST_WORLD) {
        onGiftHit(gs);
        expired = true;
      }
      if (expired) {
        if (gift.mesh.parent) gift.mesh.parent.remove(gift.mesh);
        gifts.splice(i, 1);
      }
    }
  }
  requestAnimationFrame(frame);

  window.FlySanta = {
    boost: boost,
    spawnNow: function () { var gs = gameState(); return flying(gs) ? spawnSanta(gs) : false; },
    hitCount: function () { return hitCount; },
    _test: { giftVelocity: giftVelocity, stepGift: stepGift, HIT_DIST_WORLD: HIT_DIST_WORLD }
  };
})();

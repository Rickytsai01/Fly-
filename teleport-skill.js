'use strict';
/*
 * Fly 中距離傳送技能（可套用動畫模組）
 * 用法：由 phone-controller.js 自動載入，不用改 index.html。
 * 遊戲主程式的 state 是頂層 const，後載入的 script 可直接讀取。
 * 按 T 或點「🌀 傳送」按鈕：飛機向前傳送 5 km，冷卻 10 秒。
 * 動畫：傳送門光圈開啟 → 速度線加速 → 白光閃爍（此時移動飛機）→ 光圈收合。
 */
(function () {
  if (window.__flyTeleportLoaded) return;
  window.__flyTeleportLoaded = true;

  var DISTANCE_KM = 5;          // 中距離傳送距離
  var COOLDOWN_MS = 10000;      // 冷卻時間
  var M_TO_WORLD = 0.1;         // 與遊戲相同：1 公尺 = 0.1 世界單位
  var lastCastAt = 0;
  var casting = false;

  // ---------- UI ----------
  var style = document.createElement('style');
  style.textContent =
    '#flyTpBtn{position:fixed;right:14px;top:60px;z-index:35;padding:10px 14px;border-radius:999px;' +
    'border:1px solid rgba(34,211,238,.7);background:rgba(2,6,23,.85);color:#a5f3fc;font:600 14px system-ui;' +
    'cursor:pointer;box-shadow:0 4px 18px rgba(0,0,0,.35)}' +
    '#flyTpBtn:disabled{opacity:.45;cursor:default}' +
    '#flyTpFx{position:fixed;inset:0;z-index:34;pointer-events:none;display:none}' +
    '#flyTpMsg{position:fixed;left:50%;top:158px;transform:translateX(-50%);z-index:35;max-width:calc(100vw - 24px);text-align:center;display:none;' +
    'padding:10px 20px;border-radius:999px;background:rgba(2,6,23,.85);color:#a5f3fc;' +
    'font:700 18px system-ui;border:1px solid rgba(34,211,238,.7)}';
  document.head.appendChild(style);

  var btn = document.createElement('button');
  btn.id = 'flyTpBtn';
  btn.type = 'button';
  btn.textContent = '🌀 傳送 5km (T)';
  document.body.appendChild(btn);

  var msg = document.createElement('div');
  msg.id = 'flyTpMsg';
  document.body.appendChild(msg);

  var canvas = document.createElement('canvas');
  canvas.id = 'flyTpFx';
  document.body.appendChild(canvas);
  var ctx = canvas.getContext('2d');

  function showMsg(text, ms) {
    msg.textContent = text;
    msg.style.display = 'block';
    setTimeout(function () { msg.style.display = 'none'; }, ms || 2200);
  }

  function updateBtn() {
    var remain = COOLDOWN_MS - (Date.now() - lastCastAt);
    if (casting) { btn.disabled = true; btn.textContent = '🌀 傳送中…'; }
    else if (remain > 0) { btn.disabled = true; btn.textContent = '🌀 冷卻 ' + Math.ceil(remain / 1000) + ' 秒'; }
    else { btn.disabled = false; btn.textContent = '🌀 傳送 5km (T)'; }
  }
  setInterval(updateBtn, 250);

  // ---------- 動畫 ----------
  function playAnimation(onMidpoint) {
    return new Promise(function (resolve) {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      canvas.style.display = 'block';
      var cx = canvas.width / 2, cy = canvas.height / 2;
      var maxR = Math.min(canvas.width, canvas.height) * 0.42;
      var particles = [];
      for (var i = 0; i < 90; i++) {
        particles.push({
          angle: Math.random() * Math.PI * 2,
          dist: 0.4 + Math.random() * 0.9,
          speed: 0.6 + Math.random() * 1.6,
          size: 1 + Math.random() * 2.6
        });
      }
      var start = performance.now();
      var DURATION = 1250;
      var midpointDone = false;
      var finished = false;
      function finish() {
        if (finished) return;
        finished = true;
        if (!midpointDone) { midpointDone = true; if (onMidpoint) onMidpoint(); }
        canvas.style.display = 'none';
        resolve();
      }
      // 保險：rAF 被節流或主迴圈卡住時，計時器仍保證傳送完成、狀態結束
      setTimeout(finish, DURATION + 400);

      function frame(now) {
        var t = Math.min(1, (now - start) / DURATION); // 0~1
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // 光圈半徑：前半擴大、後半收合
        var ringT = t < 0.5 ? t * 2 : (1 - t) * 2;
        var ease = 1 - Math.pow(1 - ringT, 3);
        var r = maxR * ease;

        // 速度線（加速衝刺感）
        if (t > 0.25 && t < 0.8) {
          ctx.strokeStyle = 'rgba(165,243,252,0.55)';
          ctx.lineWidth = 2;
          for (var s = 0; s < 42; s++) {
            var a = (s / 42) * Math.PI * 2 + t * 0.6;
            var inner = r * 0.55, outer = r * (1.25 + ((s * 37) % 10) / 14);
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
            ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
            ctx.stroke();
          }
        }

        // 旋轉光圈（三層）
        for (var layer = 0; layer < 3; layer++) {
          ctx.beginPath();
          ctx.arc(cx, cy, r * (1 - layer * 0.14), t * (4 + layer * 2), t * (4 + layer * 2) + Math.PI * 1.55);
          ctx.strokeStyle = layer === 0 ? 'rgba(34,211,238,0.95)' : 'rgba(103,232,249,0.65)';
          ctx.lineWidth = 7 - layer * 2;
          ctx.shadowColor = '#22d3ee';
          ctx.shadowBlur = 10;
          ctx.stroke();
        }
        ctx.shadowBlur = 0;

        // 粒子往中心聚集 / 散開
        particles.forEach(function (p) {
          var d = p.dist * maxR * (t < 0.5 ? (1 - t * 1.7) : (t - 0.5) * 2.2);
          var a = p.angle + t * p.speed * 5;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * Math.max(0, d), cy + Math.sin(a) * Math.max(0, d), p.size, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(207,250,254,0.9)';
          ctx.fill();
        });

        // 中點白光閃爍 + 真正移動飛機
        if (t >= 0.5 && !midpointDone) {
          midpointDone = true;
          if (onMidpoint) onMidpoint();
        }
        if (t > 0.42 && t < 0.62) {
          var flash = 1 - Math.abs(t - 0.52) / 0.1;
          ctx.fillStyle = 'rgba(255,255,255,' + (flash * 0.85) + ')';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        if (finished) return;
        if (t < 1) requestAnimationFrame(frame);
        else finish();
      }
      requestAnimationFrame(frame);
    });
  }

  // ---------- 技能 ----------
  function cast() {
    if (casting) return;
    var remain = COOLDOWN_MS - (Date.now() - lastCastAt);
    if (remain > 0) { showMsg('傳送冷卻中，還要 ' + Math.ceil(remain / 1000) + ' 秒'); return; }
    var gameState = window.__flyState || null;
    if (!gameState) { try { gameState = state; } catch (e) { gameState = null; } }
    if (!gameState || !gameState.pos) { showMsg('傳送技能尚未接上遊戲狀態'); return; }
    if (gameState.phase && gameState.phase !== 'FLIGHT') {
      showMsg('開始飛行後才能施放傳送技能');
      return;
    }
    if (gameState.onGround) {
      showMsg('還沒離地，先起飛再施放傳送');
      return;
    }
    casting = true;
    lastCastAt = Date.now();
    // 最終保險：任何情況下 3 秒內結束 casting，避免按鈕卡在「傳送中…」
    setTimeout(function () { if (casting) { casting = false; updateBtn(); } }, 3000);
    updateBtn();
    // 冷卻結束時主動刷新按鈕，確保一定能再次施放
    setTimeout(updateBtn, COOLDOWN_MS + 50);
    playAnimation(function () {
      var distWorld = DISTANCE_KM * 1000 * M_TO_WORLD;
      gameState.pos.x += Math.sin(gameState.heading) * distWorld;
      gameState.pos.z -= Math.cos(gameState.heading) * distWorld;
      // 新位置地形可能比目前高度高（例如機場附近低空傳送進丘陵）：
      // 抬升到地形上方安全高度，避免傳送後埋進地底、觸地墜毀，
      // 造成場景看不見且技能之後不能再用。
      var game = window.__flyGame || null;
      if (game && typeof game.getTerrainGroundHeightWorld === 'function') {
        var groundY = game.getTerrainGroundHeightWorld(gameState.pos.x, gameState.pos.z);
        var minY = groundY + 12; // 地形上方 120 m
        if (Number.isFinite(minY) && gameState.pos.y < minY) gameState.pos.y = minY;
      }
      gameState.onGround = false;
      if (typeof gameState.liftoffGraceTimer === 'number') {
        gameState.liftoffGraceTimer = Math.max(gameState.liftoffGraceTimer, 1.2);
      }
      if (typeof gameState.verticalSpeedMs === 'number' && gameState.verticalSpeedMs < 0) {
        gameState.verticalSpeedMs = 0;
      }
      // 立刻依新位置串流地形圖磚，機場/樹木/建築物才會正常顯示
      if (game && typeof game.refreshTerrainAt === 'function') game.refreshTerrainAt();
    }).then(function () {
      casting = false;
      updateBtn();
      showMsg('🌀 傳送成功！向前移動 ' + DISTANCE_KM + ' km');
    }, function () {
      casting = false;
      updateBtn();
    });
  }

  btn.addEventListener('click', cast);
  window.addEventListener('keydown', function (e) {
    if (e.code === 'KeyT' && !e.repeat) cast();
  });

  // 供手機搖桿或其他程式呼叫
  window.FlyTeleport = { cast: cast, playAnimation: playAnimation, distanceKm: DISTANCE_KM };
})();

'use strict';
/*
 * Fly 目標機場無敵區域
 * 目的地機場 5 km 範圍內為無敵區域：飛行中進入此區域，
 * 立刻判定任務完成（發放本趟薪資與著陸獎金），不會墜毀。
 * 由 phone-controller.js 自動載入；需要 index.html 暴露 window.__flyGame。
 */
(function () {
  if (window.__flyGoalZoneLoaded) return;
  window.__flyGoalZoneLoaded = true;

  var ZONE_KM = 5;
  var WORLD_TO_KM = 0.01;
  var armed = false;      // 曾離開過無敵區域才啟動，避免起飛機場就是目的地時秒完成
  var completed = false;

  var style = document.createElement('style');
  style.textContent =
    '#flyGoalBadge{position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:35;max-width:calc(100vw - 24px);text-align:center;display:none;' +
    'padding:8px 18px;border-radius:999px;background:rgba(2,6,23,.88);color:#bbf7d0;' +
    'font:700 15px system-ui;border:1px solid rgba(34,197,94,.8);box-shadow:0 4px 18px rgba(0,0,0,.35)}' +
    '#flyGoalFx{position:fixed;inset:0;z-index:34;pointer-events:none;display:none}';
  document.head.appendChild(style);

  var badge = document.createElement('div');
  badge.id = 'flyGoalBadge';
  document.body.appendChild(badge);

  var canvas = document.createElement('canvas');
  canvas.id = 'flyGoalFx';
  document.body.appendChild(canvas);
  var ctx = canvas.getContext('2d');

  function celebrate(done) {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.style.display = 'block';
    var cx = canvas.width / 2, cy = canvas.height / 2;
    var maxR = Math.min(canvas.width, canvas.height) * 0.46;
    var start = performance.now();
    var DURATION = 1400;
    function frame(now) {
      var t = Math.min(1, (now - start) / DURATION);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // 金色護盾光圈擴散
      for (var layer = 0; layer < 3; layer++) {
        var r = maxR * Math.min(1, t * 1.4) * (1 - layer * 0.16);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(250,204,21,' + (0.9 - t * 0.7 - layer * 0.2) + ')';
        ctx.lineWidth = 8 - layer * 2;
        ctx.shadowColor = '#facc15';
        ctx.shadowBlur = 26;
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      // 星光粒子
      for (var i = 0; i < 70; i++) {
        var a = (i / 70) * Math.PI * 2 + t * 2.2;
        var d = maxR * t * (0.55 + ((i * 29) % 10) / 16);
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(254,249,195,' + (1 - t) + ')';
        ctx.fill();
      }
      if (t < 1) requestAnimationFrame(frame);
      else { canvas.style.display = 'none'; done(); }
    }
    requestAnimationFrame(frame);
  }

  setInterval(function () {
    var game = window.__flyGame;
    if (!game || !game.state || !game.getAirport) return;
    var state = game.state;

    if (state.phase !== 'FLIGHT') {
      badge.style.display = 'none';
      if (state.phase === 'MENU' || state.phase === 'ENDED') { armed = false; completed = false; }
      return;
    }
    if (completed) return;

    var dest = game.getAirport(state.arrCode);
    var distKm = Math.hypot(state.pos.x - dest.x, state.pos.z - dest.z) * WORLD_TO_KM;

    if (distKm > ZONE_KM) armed = true;

    if (distKm <= ZONE_KM + 5 && armed) {
      badge.style.display = 'block';
      badge.textContent = distKm <= ZONE_KM
        ? '🛡️ 已進入無敵區域！任務完成'
        : '🛡️ 無敵區域在前方 ' + distKm.toFixed(1) + ' km（進入 5 km 直接完成任務）';
    } else {
      badge.style.display = 'none';
    }

    // 飛行中進入無敵區域：直接完成任務（無敵，不會墜毀）
    if (armed && !state.onGround && distKm <= ZONE_KM) {
      completed = true;
      state.throttle = 0;
      state.autopilot = false;
      badge.textContent = '🛡️ 已進入無敵區域！任務完成';
      celebrate(function () {
        badge.style.display = 'none';
        if (game.showMissionResult) game.showMissionResult(true, '', -120);
      });
    }
  }, 250);
})();

// Fly 補完模組：天氣資訊牌、機場地勤車輛、AI 交通機、停機坪細節。
// 只用既有六座機場與既有飛機，不新增機場/飛機。由 phone-controller.js 自動載入。
(function () {
  'use strict';
  if (window.__flySimCompletionLoaded) return;
  window.__flySimCompletionLoaded = true;

  // ---------- 天氣資訊牌（ISA 溫度/氣壓/密度高度 + 風況） ----------
  var style = document.createElement('style');
  style.textContent =
    '#flyWxBadge{position:fixed;left:14px;bottom:92px;z-index:60;padding:8px 12px;border-radius:12px;' +
    'background:rgba(2,6,23,.78);color:#e2e8f0;font:600 12px/1.5 system-ui,sans-serif;' +
    'border:1px solid rgba(56,189,248,.45);pointer-events:none;display:none;max-width:calc(100vw - 28px)}' +
    '#flyTrafficWarn{position:fixed;left:50%;top:196px;transform:translateX(-50%);z-index:35;' +
    'padding:8px 14px;border-radius:999px;background:rgba(69,10,10,.85);color:#fecaca;' +
    'font:700 13px system-ui,sans-serif;border:1px solid rgba(248,113,113,.7);pointer-events:none;' +
    'display:none;max-width:calc(100vw - 24px);text-align:center}' +
    '@media (max-height:480px){#flyWxBadge{bottom:64px;font-size:11px;padding:6px 9px}}';
  document.head.appendChild(style);
  var wx = document.createElement('div');
  wx.id = 'flyWxBadge';
  document.body.appendChild(wx);
  var warn = document.createElement('div');
  warn.id = 'flyTrafficWarn';
  warn.textContent = '⚠️ 交通警告：附近有其他飛機';
  document.body.appendChild(warn);

  function game() { return window.__flyGame || null; }
  function state() { var g = game(); return g && g.state; }

  setInterval(function () {
    var st = state();
    if (!st || st.phase !== 'FLIGHT') { wx.style.display = 'none'; return; }
    var altM = Math.max(0, (st.pos.y || 0) * 10);
    var isa = window.FlightPhysics && window.FlightPhysics.isaAtmosphere
      ? window.FlightPhysics.isaAtmosphere(altM, st.isaDeltaC != null ? st.isaDeltaC : 8)
      : { temperatureC: 15 + (st.isaDeltaC || 0) - altM * 0.0065, pressureHpa: 1013.25 * Math.pow(Math.max(0.1, 1 - altM / 44330), 5.255), densityAltitudeM: altM };
    wx.textContent = '🌡️ 外界溫度 ' + isa.temperatureC.toFixed(0) + '°C（ISA' +
      ((st.isaDeltaC || 0) >= 0 ? '+' : '') + (st.isaDeltaC || 0).toFixed(0) + '）｜氣壓 ' +
      isa.pressureHpa.toFixed(0) + ' hPa｜密度高度 ' + Math.round(isa.densityAltitudeM) + ' m｜風 ' +
      Math.round(st.windDirectionDeg || 0) + '°/' + Math.round(st.windSpeedKts || 0) + ' kt';
    wx.style.display = 'block';
  }, 600);

  // ---------- 3D 補完：地勤車輛 / AI 交通機 / 停機坪細節 ----------
  var built = false;
  var detailGroups = [];
  var vehicles = [];
  var traffic = [];

  function localToWorld(ap, lx, lz) {
    var h = ap.rwyHeading * Math.PI / 180;
    var cx = ap.x + (ap.rwyCenterOffsetX || 0);
    var cz = ap.z + (ap.rwyCenterOffsetZ || 0);
    return {
      x: cx + Math.cos(h) * lx - Math.sin(h) * lz,
      z: cz + Math.sin(h) * lx + Math.cos(h) * lz,
      heading: h
    };
  }

  function box(w, hgt, d, color, x, y, z) {
    var m = new THREE.Mesh(
      new THREE.BoxGeometry(w, hgt, d),
      new THREE.MeshStandardMaterial({ color: color, roughness: 0.85 })
    );
    m.position.set(x, y, z);
    return m;
  }

  function buildAirportDetail(scene, ap) {
    var taxiwayOffset = ap.rwyWidth * 0.5 + 5;
    var group = new THREE.Group();
    var cx = ap.x + (ap.rwyCenterOffsetX || 0);
    var cz = ap.z + (ap.rwyCenterOffsetZ || 0);
    group.position.set(cx, (ap.groundY || 0) + 0.04, cz);
    group.rotation.y = -ap.rwyHeading * Math.PI / 180;

    // 停機坪混凝土（航廈前方，polygonOffset 防閃爍）
    var apron = new THREE.Mesh(
      new THREE.PlaneGeometry(34, ap.rwyLen * 0.55),
      new THREE.MeshStandardMaterial({
        color: 0x6b7280, roughness: 0.95,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
      })
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(taxiwayOffset + 12, 0.012, 0);
    apron.receiveShadow = true;
    group.add(apron);

    // 停機位標線 + 空橋 + 航廈窗帶
    var lineMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6
    });
    for (var i = -2; i <= 2; i++) {
      var standZ = i * ap.rwyLen * 0.11;
      var line = new THREE.Mesh(new THREE.PlaneGeometry(16, 0.35), lineMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(taxiwayOffset + 12, 0.03, standZ);
      group.add(line);
      var bridge = box(9, 0.55, 0.8, 0xd6d3d1, taxiwayOffset + 8.5, 0.75, standZ + 2.2);
      bridge.castShadow = true;
      group.add(bridge);
      group.add(box(0.5, 0.75, 0.5, 0x78716c, taxiwayOffset + 5.5, 0.38, standZ + 2.2));
    }
    var windowBand = new THREE.Mesh(
      new THREE.PlaneGeometry(ap.rwyLen * 0.34, 0.8),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
    );
    windowBand.rotation.y = -Math.PI / 2;
    windowBand.position.set(taxiwayOffset + 7 - 2.55, 1.7, 0);
    group.add(windowBand);

    // 滑行道指示牌 + 等待線
    [-0.25, 0, 0.25].forEach(function (f) {
      var sign = box(0.18, 0.7, 2.2, 0x111827, taxiwayOffset - 3.4, 0.55, ap.rwyLen * f);
      group.add(sign);
      var face = box(0.06, 0.5, 2.0, 0xfacc15, taxiwayOffset - 3.55, 0.55, ap.rwyLen * f);
      group.add(face);
    });
    [-0.18, 0.18].forEach(function (f) {
      for (var s = 0; s < 2; s++) {
        var hold = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.3), lineMat);
        hold.rotation.x = -Math.PI / 2;
        hold.position.set(taxiwayOffset, 0.032, ap.rwyLen * f + s * 0.8);
        group.add(hold);
      }
    });
    scene.add(group);
    detailGroups.push({ group: group, ap: ap });

    // 地勤車輛：沿平行滑行道來回（引導車/行李車/油罐車）
    var kinds = [
      { color: 0xfacc15, len: 1.5, speed: 3.2, phase: 0 },
      { color: 0xe2e8f0, len: 2.2, speed: 2.4, phase: 0.45 },
      { color: 0xf97316, len: 2.8, speed: 1.9, phase: 0.8 }
    ];
    kinds.forEach(function (kind) {
      var v = new THREE.Group();
      var body = box(0.8, 0.5, kind.len, kind.color, 0, 0.38, 0);
      body.castShadow = true;
      v.add(body);
      v.add(box(0.72, 0.42, 0.6, 0x1e293b, 0, 0.78, -kind.len * 0.28));
      var beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
      );
      beacon.position.set(0, 1.08, -kind.len * 0.28);
      v.add(beacon);
      scene.add(v);
      vehicles.push({
        mesh: v, beacon: beacon, ap: ap, laneX: taxiwayOffset,
        range: ap.rwyLen * 0.34, speed: kind.speed, phase: kind.phase
      });
    });
  }

  function buildTrafficPlane(color) {
    var g = new THREE.Group();
    var mat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.6 });
    var fus = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.4, 7, 10), mat);
    fus.rotation.x = Math.PI / 2;
    g.add(fus);
    var wing = box(9, 0.14, 1.5, color, 0, 0, 0.4);
    g.add(wing);
    g.add(box(3.2, 0.12, 0.9, color, 0, 0.25, 3.3));
    g.add(box(0.12, 1.5, 0.9, 0x0369a1, 0, 0.85, 3.3));
    var strobe = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    strobe.position.set(0, 0.7, 0);
    g.add(strobe);
    g.userData.strobe = strobe;
    return g;
  }

  function build() {
    var g = game();
    if (!g || !g.scene || !g.airports || typeof THREE === 'undefined') return false;
    g.airports.forEach(function (ap) { buildAirportDetail(g.scene, ap); });
    // AI 交通機：在出發/目的地機場附近飛五邊（純視覺，無碰撞）
    [0, 1, 2].forEach(function (i) {
      var mesh = buildTrafficPlane([0xf8fafc, 0xbae6fd, 0xfde68a][i]);
      g.scene.add(mesh);
      traffic.push({
        mesh: mesh, slot: i, angle: i * 2.1,
        radius: 230 + i * 55, alt: 95 + i * 22, speed: 0.055 + i * 0.008
      });
    });
    built = true;
    return true;
  }

  var last = performance.now();
  var lastTick = 0;
  var warnUntil = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    if (now - lastTick < 33) return; // 約 30fps 更新即可，省效能
    var dt = Math.min(0.1, (now - last) / 1000);
    last = now; lastTick = now;
    // 機場座標/高度在地圖資料載入後才更新，設施群組跟著同步位置
    detailGroups.forEach(function (d) {
      d.group.position.set(d.ap.x + (d.ap.rwyCenterOffsetX || 0), (d.ap.groundY || 0) + 0.3, d.ap.z + (d.ap.rwyCenterOffsetZ || 0));
    });
    if (!built && !build()) return;
    var st = state();
    if (!st) return;
    var t = now / 1000;

    vehicles.forEach(function (v) {
      if (st.pos && Math.hypot(st.pos.x - v.ap.x, st.pos.z - v.ap.z) > 2600) { v.mesh.visible = false; return; }
      v.mesh.visible = true;
      var cycle = (t * v.speed / (v.range * 2) + v.phase) % 2;
      var f = cycle < 1 ? cycle : 2 - cycle;
      var lz = -v.range + f * v.range * 2;
      var dir = cycle < 1 ? 1 : -1;
      // 玩家靠近時讓行停下
      var w = localToWorld(v.ap, v.laneX, lz);
      var nearPlayer = st.pos && Math.hypot(st.pos.x - w.x, st.pos.z - w.z) < 14 && st.onGround;
      if (!nearPlayer) {
        v.mesh.position.set(w.x, (v.ap.groundY || 0) + 0.1, w.z);
        v.mesh.rotation.y = -(w.heading + (dir > 0 ? Math.PI : 0));
      }
      v.beacon.visible = Math.sin(t * 6 + v.phase * 9) > 0;
    });

    var g = game();
    traffic.forEach(function (tr) {
      var code = tr.slot === 0 ? st.depCode : st.arrCode;
      var ap = g.getAirport ? g.getAirport(code) : null;
      if (!ap) return;
      tr.angle += tr.speed * dt * (st.simSpeed || 1);
      var x = ap.x + Math.cos(tr.angle) * tr.radius;
      var z = ap.z + Math.sin(tr.angle) * tr.radius;
      tr.mesh.position.set(x, (ap.groundY || 0) + tr.alt, z);
      var heading = Math.atan2(-Math.sin(tr.angle), -Math.cos(tr.angle));
      tr.mesh.rotation.set(0, -heading, 0.28);
      tr.mesh.userData.strobe.visible = Math.sin(t * 4 + tr.slot * 2) > 0.55;
      if (st.phase === 'FLIGHT' && !st.onGround && st.pos &&
          Math.hypot(st.pos.x - x, st.pos.z - z) < 55 &&
          Math.abs(st.pos.y - tr.mesh.position.y) < 12) {
        warnUntil = now + 2500;
      }
    });
    warn.style.display = now < warnUntil ? 'block' : 'none';
  }
  requestAnimationFrame(tick);
})();

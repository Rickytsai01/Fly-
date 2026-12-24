// Fly 開場流程：開始遊戲 → 地圖環繞介紹（約 12 秒）→ 選擇模式 → 登機動畫／快速登機／直接起飛
// 獨立模組，由 index.html 載入；地圖介紹使用遊戲既有地形場景做環繞運鏡。
(function () {
  'use strict';

  // ---------- 純狀態機（供測試） ----------
  var TRANSITIONS = {
    START: { start: 'MAP' },
    MAP: { finish: 'MODE', skip: 'MODE' },
    MODE: { boarding: 'BOARDING', quick: 'QUICK', takeoff: 'TAKEOFF', planning: 'PLANNING' },
    BOARDING: { done: 'DONE' },
    QUICK: { done: 'DONE' },
    TAKEOFF: { done: 'DONE' },
    PLANNING: { done: 'DONE' },
    DONE: {}
  };
  function nextState(state, event) {
    var table = TRANSITIONS[state] || {};
    return table[event] || state;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { nextState: nextState, TRANSITIONS: TRANSITIONS };
  }
  if (typeof document === 'undefined') return;
  if (window.__flyIntroLoaded) return;
  window.__flyIntroLoaded = true;

  var MAP_SECONDS = 14; // 七座機場各約 1.9 秒，高雄排最後也有完整介紹時間
  // 七座機場標記：六座為遊戲既有機場座標，松山為介紹標記（不新增可飛機場）
  // 標記座標依真實地理位置：TWD97 DEM 座標（桃園 TPE 原點，1 世界單位=10m），
  // 與 data/taiwan-map.json airports 一致；松山依經緯度 25.069N,121.552E 換算。
  var MARKERS = [
    { code: 'TPE', x: 0, z: 0, name: '桃園國際機場', caption: '北部樞紐：桃園 TPE' },
    { code: 'TSA', x: 3198, z: 84, name: '松山機場', caption: '首都門戶：松山 TSA' },
    { code: 'RMQ', x: -6215, z: 9023, name: '台中清泉崗機場', caption: '中部樞紐：台中 RMQ' },
    { code: 'MZG', x: -16365, z: 16670, name: '澎湖馬公機場', caption: '離島：澎湖 MZG' },
    { code: 'HUN', x: 3913, z: 11684, name: '花蓮機場', caption: '東部海岸：花蓮 HUN' },
    { code: 'TTT', x: -1318, z: 25748, name: '台東豐年機場', caption: '東南門戶：台東 TTT' },
    { code: 'KHH', x: -9046, z: 27702, name: '高雄國際機場', caption: '南部樞紐：高雄 KHH' }
  ];

  var stage = 'START';
  var music = null;
  var rafId = null;

  // ---------- 輕鬆背景音樂（Web Audio 合成，無外連音樂檔） ----------
  function startMusic() {
    if (music) { if (music.ctx.state === 'suspended') music.ctx.resume(); return; }
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      var ctx = new Ctx();
      var master = ctx.createGain(); master.gain.value = 0.45; // 手機喇叭也聽得清楚，但經壓縮器不刺耳
      var comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
      music = { ctx: ctx, master: master, muted: false, timer: null, step: 0 };
      var chords = [[261.63, 329.63, 392.0], [220.0, 261.63, 329.63], [174.61, 220.0, 261.63], [196.0, 246.94, 293.66]];
      function note(freq, when, dur, type, vol) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.value = freq;
        g.gain.setValueAtTime(0, when);
        g.gain.linearRampToValueAtTime(vol, when + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
        o.connect(g); g.connect(master); o.start(when); o.stop(when + dur + 0.05);
      }
      function pad(freqs, when, dur) {
        freqs.forEach(function (f) {
          [-4, 4].forEach(function (detune) {
            var o = ctx.createOscillator(), g = ctx.createGain(), flt = ctx.createBiquadFilter();
            o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = detune;
            flt.type = 'lowpass'; flt.frequency.value = 900;
            g.gain.setValueAtTime(0, when);
            g.gain.linearRampToValueAtTime(0.028, when + dur * 0.35);
            g.gain.linearRampToValueAtTime(0, when + dur);
            o.connect(flt); flt.connect(g); g.connect(master);
            o.start(when); o.stop(when + dur + 0.05);
          });
        });
      }
      var beat = 60 / 72; // 72 BPM
      function scheduleBar() {
        if (!music) return;
        var chord = chords[music.step % chords.length];
        var t0 = ctx.currentTime + 0.06;
        pad(chord, t0, beat * 4);
        for (var i = 0; i < 8; i++) {
          var f = chord[i % 3] * (i >= 6 ? 2 : 1);
          note(f, t0 + i * beat / 2, beat * 0.9, 'triangle', 0.09);
        }
        note(chord[0] / 2, t0, beat * 2, 'sine', 0.05);
        music.step++;
      }
      scheduleBar();
      music.timer = setInterval(scheduleBar, beat * 4 * 1000);
    } catch (e) { music = null; }
  }
  function fadeOutMusic() {
    if (!music) return;
    var m = music; music = null;
    try {
      m.master.gain.linearRampToValueAtTime(0, m.ctx.currentTime + 1.6);
      setTimeout(function () { clearInterval(m.timer); m.ctx.close(); }, 1800);
    } catch (e) { clearInterval(m.timer); }
  }

  // ---------- Overlay ----------
  var style = document.createElement('style');
  style.textContent =
    '#flyIntro{position:fixed;inset:0;z-index:200;font-family:system-ui,sans-serif;color:#f1f5f9}' +
    '#flyIntro .panel{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:radial-gradient(ellipse at 50% 35%,rgba(14,60,110,.55),rgba(2,8,23,.92) 75%);text-align:center;padding:20px;box-sizing:border-box}' +
    '#flyIntro h1{font-size:min(18vw,110px);letter-spacing:.18em;margin:0;font-weight:900;text-shadow:0 6px 40px rgba(56,189,248,.55)}' +
    '#flyIntro .sub{color:#bae6fd;font-size:15px;letter-spacing:.3em}' +
    '#flyIntro button{cursor:pointer;border:0;border-radius:999px;font-weight:800}' +
    '#flyIntroStart{font-size:22px;padding:16px 54px;color:#082f49;background:linear-gradient(90deg,#38bdf8,#34d399);box-shadow:0 10px 36px rgba(56,189,248,.45)}' +
    '#flyIntro .caption{position:absolute;left:50%;bottom:9%;transform:translateX(-50%);background:rgba(2,6,23,.72);border:1px solid rgba(125,211,252,.5);padding:10px 22px;border-radius:999px;font-size:17px;font-weight:700;white-space:nowrap;max-width:92vw}' +
    '#flyIntro .marker{position:absolute;transform:translate(-50%,-100%);pointer-events:none;text-align:center;transition:opacity .5s}' +
    '#flyIntro .marker .dot{width:12px;height:12px;margin:4px auto 0;border-radius:50%;background:#fbbf24;box-shadow:0 0 14px #fbbf24}' +
    '#flyIntro .marker .lbl{background:rgba(2,6,23,.75);border:1px solid rgba(251,191,36,.55);color:#fde68a;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap}' +
    '#flyIntro .marker.dim{opacity:.25}#flyIntro .marker.lit{opacity:1}' +
    '#flyIntro .corner{position:absolute;top:16px;display:flex;gap:8px;z-index:3}' +
    '#flyIntro .corner button{padding:9px 16px;background:rgba(2,6,23,.72);color:#e2e8f0;border:1px solid rgba(148,163,184,.5);font-size:13px}' +
    '#flyIntro .modes{display:flex;flex-direction:column;gap:12px;width:min(92vw,420px)}' +
    '#flyIntro .modes button{padding:16px;font-size:17px;color:#082f49;background:linear-gradient(90deg,#7dd3fc,#a7f3d0)}' +
    '#flyIntro .modes button.alt{background:rgba(15,23,42,.85);color:#e2e8f0;border:1px solid rgba(148,163,184,.5);font-size:14px;padding:12px}' +
    '#flyIntro .bar{position:absolute;left:50%;bottom:4.5%;transform:translateX(-50%);width:min(70vw,520px);height:5px;border-radius:99px;background:rgba(148,163,184,.35);overflow:hidden}' +
    '#flyIntro .bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#38bdf8,#34d399)}';
  document.head.appendChild(style);

  var root = document.createElement('div');
  root.id = 'flyIntro';
  root.innerHTML =
    '<div class="corner" style="right:16px"><button id="flyIntroMusic" type="button">🎵 音樂：開</button>' +
    '<button id="flyIntroSkip" type="button" style="display:none">跳過介紹 ⏭️</button></div>' +
    '<div class="panel" id="flyIntroStartPanel"><div class="sub">台灣上空・七座機場</div><h1>FLY</h1>' +
    '<button id="flyIntroStart" type="button">▶ 開始遊戲</button></div>' +
    '<div id="flyIntroMap" style="display:none;position:absolute;inset:0;pointer-events:none"></div>' +
    '<div class="panel" id="flyIntroMode" style="display:none;background:rgba(2,8,23,.45)">' +
    '<h2 style="margin:0;font-size:26px">選擇模式</h2><div class="modes">' +
    '<button type="button" data-mode="boarding">🛫 播放登機動畫</button>' +
    '<button type="button" data-mode="quick">⏩ 快速登機</button>' +
    '<button type="button" data-mode="takeoff">⚡ 跳過登機，直接起飛</button>' +
    '<button type="button" class="alt" data-mode="planning">🗂️ 先規劃航班（機型／航線）</button>' +
    '</div></div>';
  document.body.appendChild(root);

  var startPanel = root.querySelector('#flyIntroStartPanel');
  var mapLayer = root.querySelector('#flyIntroMap');
  var modePanel = root.querySelector('#flyIntroMode');
  var skipBtn = root.querySelector('#flyIntroSkip');
  var musicBtn = root.querySelector('#flyIntroMusic');
  var menu = document.getElementById('mainMenuModal');
  if (menu) menu.style.visibility = 'hidden';

  musicBtn.addEventListener('click', function () {
    if (!music) { startMusic(); musicBtn.textContent = '🎵 音樂：開'; return; }
    music.muted = !music.muted;
    music.master.gain.value = music.muted ? 0 : 0.45;
    musicBtn.textContent = music.muted ? '🔇 音樂：關' : '🎵 音樂：開';
  });

  function setStage(event) { stage = nextState(stage, event); return stage; }

  function projectMarkers(els) {
    var game = window.__flyGame;
    if (!game || !game.camera || typeof THREE === 'undefined') return;
    var placed = [];
    els.forEach(function (item) {
      var v = new THREE.Vector3(item.x, 60, item.z).project(game.camera);
      var offscreen = v.z > 1 || v.x < -1.05 || v.x > 1.05 || v.y < -1.05 || v.y > 1.05;
      item.el.style.display = offscreen ? 'none' : 'block';
      if (offscreen) return;
      var px = (v.x * 0.5 + 0.5) * window.innerWidth;
      var py = (-v.y * 0.5 + 0.5) * window.innerHeight;
      // 標籤避讓：桃園/松山、高雄/台東等相近標籤重疊時，垂直錯開（圓點位置不動，仍貼真實座標）
      var w = 120, h = 40, guard = 0;
      while (guard++ < 8 && placed.some(function (q) { return Math.abs(q.x - px) < w && Math.abs(q.y - py) < h; })) py -= h;
      placed.push({ x: px, y: py });
      item.el.style.left = px + 'px';
      item.el.style.top = py + 'px';
    });
  }

  function runMapIntro() {
    setStage('start');
    startPanel.style.display = 'none';
    mapLayer.style.display = 'block';
    skipBtn.style.display = '';
    var game = window.__flyGame || {};
    var airports = game.airports || [];
    var els = MARKERS.map(function (m) {
      var x = m.x, z = m.z; // 真實地理座標，不受 DEM 非同步載入時機影響
      var el = document.createElement('div');
      el.className = 'marker dim';
      el.innerHTML = '<div class="lbl">' + m.name + ' ' + m.code + '</div><div class="dot"></div>';
      mapLayer.appendChild(el);
      return { el: el, x: x, z: z, caption: m.caption };
    });
    var caption = document.createElement('div');
    caption.className = 'caption';
    caption.textContent = '歡迎來到台灣上空';
    mapLayer.appendChild(caption);
    var bar = document.createElement('div');
    bar.className = 'bar'; bar.innerHTML = '<i></i>';
    mapLayer.appendChild(bar);
    var barFill = bar.querySelector('i');

    // 鏡頭拉高拉遠並置中全島（含澎湖）：島嶼範圍約 x -16365..7804、z -2454..35249，中心約 (-4300,16400)
    window.__flyIntroOrbit = { active: true, angle: -Math.PI / 2, radius: 26500, height: 19500, centerX: -4300, centerZ: 16400, lookY: 0 };
    var t0 = performance.now();
    function frame(now) {
      if (stage !== 'MAP') return;
      var t = (now - t0) / 1000;
      var p = Math.min(1, t / MAP_SECONDS);
      var eased = p * p * (3 - 2 * p);
      window.__flyIntroOrbit.angle = -Math.PI / 2 + eased * Math.PI * 2;
      var aspect = window.innerWidth / Math.max(1, window.innerHeight);
      var fit = Math.max(1, Math.min(2.3, 1.12 / aspect)); // 直式手機視野窄，鏡頭拉遠讓全島含澎湖入鏡
      window.__flyIntroOrbit.radius = (26500 - eased * 2500) * fit;
      window.__flyIntroOrbit.height = (19500 - eased * 1800) * fit;
      barFill.style.width = (p * 100) + '%';
      var segT = Math.max(0, t - 0.8); var idx = Math.min(els.length - 1, Math.floor(segT / ((MAP_SECONDS - 0.8) / els.length)));
      els.forEach(function (item, i) { item.el.className = 'marker ' + (i <= idx ? 'lit' : 'dim'); });
      caption.textContent = t < 0.8 ? '歡迎來到台灣上空' : els[idx].caption;
      projectMarkers(els);
      if (p >= 1) { finishMap('finish'); return; }
      rafId = requestAnimationFrame(frame);
    }
    rafId = requestAnimationFrame(frame);
  }

  function finishMap(event) {
    if (stage !== 'MAP') return;
    setStage(event);
    if (rafId) cancelAnimationFrame(rafId);
    if (window.__flyIntroOrbit) window.__flyIntroOrbit.active = false;
    mapLayer.style.display = 'none';
    skipBtn.style.display = 'none';
    modePanel.style.display = 'flex';
  }
  skipBtn.addEventListener('click', function () { finishMap('skip'); });

  function closeIntro() {
    root.remove();
    if (menu) menu.style.visibility = '';
    // 進入飛行後音樂淡出，不干擾飛行音效
    var poll = setInterval(function () {
      var st = window.__flyState;
      if (!st || st.phase === 'FLIGHT') { clearInterval(poll); fadeOutMusic(); }
    }, 500);
    setTimeout(function () { clearInterval(poll); fadeOutMusic(); }, 90000);
  }

  // ---------- 旅客登機動畫（預覽版 2D 呈現，取代遊戲 3D 登機） ----------
  function runBoarding2D() {
    var TOTAL = 120, DUR = 13;
    var wrap = document.createElement('div');
    wrap.style.cssText = 'position:absolute;inset:0;background:linear-gradient(#7dd3fc,#e0f2fe 55%,#cbd5e1 56%,#94a3b8)';
    var cv = document.createElement('canvas');
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    wrap.appendChild(cv);
    var hud = document.createElement('div');
    hud.style.cssText = 'position:absolute;left:50%;top:18px;transform:translateX(-50%);background:rgba(2,6,23,.72);border:1px solid rgba(125,211,252,.5);padding:10px 22px;border-radius:999px;font-size:17px;font-weight:700;white-space:nowrap';
    wrap.appendChild(hud);
    var skip = document.createElement('button');
    skip.type = 'button'; skip.textContent = '跳過登機 ⏭️';
    skip.style.cssText = 'position:absolute;right:16px;bottom:16px;padding:10px 18px;background:rgba(2,6,23,.72);color:#e2e8f0;border:1px solid rgba(148,163,184,.5);border-radius:999px;font-weight:800;cursor:pointer';
    wrap.appendChild(skip);
    root.appendChild(wrap);
    modePanel.style.display = 'none';

    var colors = ['#ef4444','#f59e0b','#10b981','#3b82f6','#8b5cf6','#ec4899','#14b8a6','#f97316'];
    var pax = [];
    for (var i = 0; i < 26; i++) pax.push({ off: i * 0.34, color: colors[i % colors.length], suit: colors[(i + 3) % colors.length], h: 0.92 + (i % 5) * 0.04 });
    var t0 = performance.now(), done = false;
    function finish() {
      if (done) return; done = true;
      wrap.remove();
      closeIntro();
      var target = document.getElementById('btnQuickTakeoff');
      if (target) target.click();
      setStage('done');
    }
    skip.addEventListener('click', finish);

    function person(ctx, x, y, s, color, suit, walk) {
      var bob = Math.abs(Math.sin(walk)) * 3 * s, leg = Math.sin(walk) * 7 * s;
      ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 4.5 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y - 26 * s + bob); ctx.lineTo(x + leg, y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y - 26 * s + bob); ctx.lineTo(x - leg, y); ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.roundRect(x - 8 * s, y - 52 * s + bob, 16 * s, 28 * s, 6 * s); ctx.fill();
      ctx.fillStyle = '#fcd9b8';
      ctx.beginPath(); ctx.arc(x, y - 60 * s + bob, 8 * s, 0, 7); ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.beginPath(); ctx.arc(x, y - 63 * s + bob, 8 * s, Math.PI, 7); ctx.fill();
      if (suit) { // 拖行李箱
        ctx.strokeStyle = '#475569'; ctx.lineWidth = 2.5 * s;
        ctx.beginPath(); ctx.moveTo(x - 8 * s, y - 34 * s + bob); ctx.lineTo(x - 22 * s, y - 18 * s); ctx.stroke();
        ctx.fillStyle = suit;
        ctx.beginPath(); ctx.roundRect(x - 34 * s, y - 20 * s, 15 * s, 20 * s, 3 * s); ctx.fill();
      }
    }
    function frame(now) {
      if (done) return;
      var t = (now - t0) / 1000;
      var W = wrap.clientWidth, H = wrap.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
      var ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var u = Math.min(W, H * 1.7) / 900; // 設計單位
      var groundY = H * 0.82;
      // 天空與停機坪
      var sky = ctx.createLinearGradient(0, 0, 0, groundY);
      sky.addColorStop(0, '#38bdf8'); sky.addColorStop(1, '#e0f2fe');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, groundY);
      ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(W * 0.88, H * 0.14, 34 * u, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      [[0.18,0.16],[0.55,0.1],[0.72,0.24]].forEach(function (c) {
        ctx.beginPath(); ctx.ellipse(W*c[0] + Math.sin(t*0.2+c[0]*9)*8, H*c[1], 62*u, 17*u, 0, 0, 7); ctx.fill();
      });
      ctx.fillStyle = '#9aa5b1'; ctx.fillRect(0, groundY, W, H - groundY);
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 3;
      ctx.setLineDash([26, 20]); ctx.beginPath(); ctx.moveTo(0, groundY + (H-groundY)*0.45); ctx.lineTo(W, groundY + (H-groundY)*0.45); ctx.stroke(); ctx.setLineDash([]);

      var boardP = Math.min(1, t / 9.5);              // 登機進度
      var doorP = Math.min(1, Math.max(0, (t - 9.5) / 1));   // 關艙門
      var bridgeP = Math.min(1, Math.max(0, (t - 10.2) / 1)); // 空橋收回
      var pushP = Math.min(1, Math.max(0, (t - 11) / 2));    // 拖車推出
      var pushEase = pushP * pushP * (3 - 2 * pushP);
      var planeX = W * 0.52 - pushEase * W * 0.16;
      var planeY = groundY - 118 * u;
      var doorX = planeX + 40 * u, doorY = planeY + 6 * u;

      // 航廈（左）
      ctx.fillStyle = '#e2e8f0'; ctx.fillRect(0, groundY - 300*u, W*0.2, 300*u);
      ctx.fillStyle = '#38bdf8';
      for (var r = 0; r < 4; r++) for (var c = 0; c < 4; c++) ctx.fillRect(14*u + c*38*u, groundY - 278*u + r*58*u, 28*u, 38*u);
      ctx.fillStyle = '#0f172a'; ctx.font = '800 ' + 22*u + 'px system-ui'; ctx.fillText('航廈', 16*u, groundY - 312*u);

      // 空橋（航廈 → 機門，收回時縮短）
      var bridgeEndX = doorX - bridgeP * (doorX - W*0.2) * 0.92;
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath(); ctx.roundRect(W*0.2, doorY - 26*u, Math.max(0, bridgeEndX - W*0.2), 52*u, 8*u); ctx.fill();
      ctx.fillStyle = '#7dd3fc';
      for (var bx = W*0.2 + 14*u; bx < bridgeEndX - 20*u; bx += 34*u) ctx.fillRect(bx, doorY - 16*u, 22*u, 20*u);
      ctx.fillStyle = '#64748b'; ctx.fillRect(bridgeEndX - 12*u, doorY + 26*u, 10*u, groundY - doorY - 40*u);

      // 旅客排隊走空橋
      if (doorP < 1) pax.forEach(function (p) {
        var pp = boardP * 1.25 - p.off * 0.055;
        if (pp < 0 || pp > 1) return;
        var x = W*0.2 + pp * (doorX - W*0.2);
        person(ctx, x, doorY + 26*u, u * p.h, p.color, p.suit, t * 9 + p.off * 7);
      });

      // 飛機（側面）
      ctx.save(); ctx.translate(planeX, planeY);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.ellipse(190*u, 0, 230*u, 52*u, 0, 0, 7); ctx.fill();           // 機身
      ctx.beginPath(); ctx.moveTo(-30*u, -18*u); ctx.lineTo(-95*u, -120*u); ctx.lineTo(-48*u, -122*u); ctx.lineTo(28*u, -30*u); ctx.closePath(); ctx.fillStyle = '#0ea5e9'; ctx.fill(); // 尾翼
      ctx.fillStyle = '#38bdf8'; ctx.fillRect(-40*u, 34*u, 460*u, 12*u);                    // 塗裝帶
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath(); ctx.moveTo(190*u, 30*u); ctx.lineTo(105*u, 118*u); ctx.lineTo(150*u, 122*u); ctx.lineTo(255*u, 34*u); ctx.closePath(); ctx.fill(); // 主翼
      ctx.fillStyle = '#cbd5e1'; ctx.beginPath(); ctx.roundRect(205*u, 62*u, 62*u, 34*u, 14*u); ctx.fill(); // 引擎
      ctx.fillStyle = '#0f172a';
      for (var wx = 90*u; wx < 390*u; wx += 26*u) { ctx.beginPath(); ctx.roundRect(wx, -22*u, 15*u, 12*u, 5*u); ctx.fill(); } // 窗
      ctx.beginPath(); ctx.roundRect(398*u, -26*u, 34*u, 16*u, 7*u); ctx.fill();            // 駕駛艙
      // 艙門（開啟→關閉）
      ctx.fillStyle = doorP >= 1 ? '#e2e8f0' : '#0f172a';
      ctx.beginPath(); ctx.roundRect(24*u, -30*u, 32*u, 62*u, 8*u); ctx.fill();
      if (doorP < 1) { // 空服員在機門（無迎接字幕）
        person(ctx, 40*u, 32*u, u * 0.98, '#0ea5e9', null, 0);
      }
      // 起落架
      ctx.strokeStyle = '#334155'; ctx.lineWidth = 6*u;
      [[70,1],[235,1],[255,1]].forEach(function (g) {
        ctx.beginPath(); ctx.moveTo(g[0]*u, 44*u); ctx.lineTo(g[0]*u, 104*u); ctx.stroke();
        ctx.fillStyle = '#1e293b'; ctx.beginPath(); ctx.arc(g[0]*u, 110*u, 13*u, 0, 7); ctx.fill();
      });
      ctx.restore();

      // 拖車（推出）
      if (pushP > 0) {
        var tugX = planeX + 70*u;
        ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.roundRect(tugX - 42*u, groundY - 34*u, 84*u, 28*u, 7*u); ctx.fill();
        ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(tugX - 24*u, groundY - 4*u, 10*u, 0, 7); ctx.arc(tugX + 24*u, groundY - 4*u, 10*u, 0, 7); ctx.fill();
        ctx.strokeStyle = '#475569'; ctx.lineWidth = 5*u;
        ctx.beginPath(); ctx.moveTo(tugX + 42*u, groundY - 16*u); ctx.lineTo(planeX + 70*u, groundY - 12*u); ctx.stroke();
      }

      var count = Math.round(boardP * TOTAL);
      hud.textContent = t < 9.5 ? '🧳 旅客登機中 ' + count + ' / ' + TOTAL
        : t < 10.2 ? '🚪 艙門關閉' : t < 11 ? '🌉 空橋收回' : '🚜 拖車推出，準備起飛';
      if (t >= DUR) { finish(); return; }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  modePanel.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-mode]');
    if (!btn || stage !== 'MODE') return;
    var mode = btn.getAttribute('data-mode');
    setStage(mode);
    if (menu) menu.style.visibility = '';
    if (mode === 'planning') { closeIntro(); return; }
    if (mode === 'boarding') { runBoarding2D(); return; } // 預覽版 2D 登機動畫，播完直接起飛就緒
    var targetId = mode === 'takeoff' ? 'btnQuickTakeoff' : 'btnStartMission';
    var target = document.getElementById(targetId);
    closeIntro();
    if (target) target.click();
    if (mode === 'quick' && window.__flyState) window.__flyState.boardingDuration = 4;
    setStage('done');
  });

  root.querySelector('#flyIntroStart').addEventListener('click', function () {
    startMusic();
    runMapIntro();
  });

  window.FlyIntro = { getStage: function () { return stage; }, nextState: nextState };
})();

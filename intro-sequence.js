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

  var MAP_SECONDS = 12;
  // 七座機場標記：六座為遊戲既有機場座標，松山為介紹標記（不新增可飛機場）
  var MARKERS = [
    { code: 'TPE', name: '桃園國際機場', caption: '北部樞紐：桃園 TPE' },
    { code: 'TSA', name: '松山機場', caption: '首都門戶：松山 TSA', x: 350, z: 320 },
    { code: 'RMQ', name: '台中清泉崗機場', caption: '中部樞紐：台中 RMQ' },
    { code: 'MZG', name: '澎湖馬公機場', caption: '離島：澎湖 MZG' },
    { code: 'HUN', name: '花蓮機場', caption: '東部海岸：花蓮 HUN' },
    { code: 'TTT', name: '台東豐年機場', caption: '東南門戶：台東 TTT' },
    { code: 'KHH', name: '高雄國際機場', caption: '南部樞紐：高雄 KHH' }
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
    els.forEach(function (item) {
      var v = new THREE.Vector3(item.x, 60, item.z).project(game.camera);
      var behind = v.z > 1;
      item.el.style.display = behind ? 'none' : 'block';
      item.el.style.left = ((v.x * 0.5 + 0.5) * window.innerWidth) + 'px';
      item.el.style.top = ((-v.y * 0.5 + 0.5) * window.innerHeight) + 'px';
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
      var ap = airports.filter(function (a) { return a.code === m.code; })[0];
      var x = ap ? ap.x : m.x, z = ap ? ap.z : m.z;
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
      window.__flyIntroOrbit.radius = 26500 - eased * 2500;
      window.__flyIntroOrbit.height = 19500 - eased * 1800;
      barFill.style.width = (p * 100) + '%';
      var idx = Math.min(els.length - 1, Math.floor(t / (MAP_SECONDS / els.length)));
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

  modePanel.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-mode]');
    if (!btn || stage !== 'MODE') return;
    var mode = btn.getAttribute('data-mode');
    setStage(mode);
    if (menu) menu.style.visibility = '';
    if (mode === 'planning') { closeIntro(); return; }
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

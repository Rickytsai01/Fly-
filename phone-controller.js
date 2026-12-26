'use strict';
/*
 * Fly 手機搖桿（遊戲端接收程式）
 * 由 index.html 以一行 <script src="phone-controller.js"></script> 載入。
 * 電腦畫面右上角直接顯示 6 位數配對碼，手機開 controller.html 輸入配對碼，
 * 透過 PeerJS WebRTC 把雙搖桿與按鈕狀態送進來，再轉成鍵盤事件控制遊戲。
 * 移除 index.html 那一行即可完全停用本功能。
 */
(function () {
  if (window.__flyPhoneControllerLoaded) return;
  window.__flyPhoneControllerLoaded = true;

  var PEERJS_CDNS = ['https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js','https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js','https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js'];
  var peer = null;
  var conn = null;
  var code = '';
  var lastState = null;
  var prevButtons = {};
  var prevAutopilot = false;
  var prevSpeed = 1;
  var prevTeleport = 0;
  var prevBoost = 0;
  var heldKeys = {}; // code -> true，目前由本程式按住的鍵
  var pulseTimer = null;
  var pulsePhase = 0;

  // ---------- UI ----------
  var style = document.createElement('style');
  style.textContent =
    '#flyPcBtn{position:fixed;right:14px;top:14px;z-index:300;padding:10px 14px;border-radius:999px;' +
    'border:1px solid rgba(148,163,184,.6);background:rgba(2,6,23,.85);color:#e2e8f0;font:600 14px system-ui;' +
    'cursor:pointer;box-shadow:0 4px 18px rgba(0,0,0,.35)}' +
    '#flyPcBtn.on{border-color:#22c55e;color:#bbf7d0}' +
    '#flyPcPanel{position:fixed;right:14px;top:112px;z-index:300;max-height:calc(100dvh - 126px);overflow-y:auto;touch-action:pan-y;width:300px;max-width:calc(100vw - 28px);' +
    'padding:16px;border-radius:16px;border:1px solid rgba(148,163,184,.5);background:rgba(2,6,23,.94);' +
    'color:#e2e8f0;font:14px/1.55 system-ui;box-shadow:0 10px 34px rgba(0,0,0,.45);display:none}' +
    '#flyPcPanel .code{font-size:40px;font-weight:800;letter-spacing:8px;text-align:center;margin:6px 0;color:#fff}' +
    '#flyPcPanel .url{word-break:break-all;background:rgba(148,163,184,.16);padding:8px;border-radius:8px;font-size:12px}' +
    '#flyPcPanel button{margin-top:10px;padding:8px 12px;border-radius:999px;border:1px solid rgba(148,163,184,.6);' +
    'background:transparent;color:#e2e8f0;cursor:pointer;font:600 13px system-ui}' +
    '#flyPcStatus{margin-top:8px;color:#fbbf24}';
  document.head.appendChild(style);

  var btn = document.createElement('button');
  btn.id = 'flyPcBtn';
  btn.type = 'button';
  btn.textContent = '配對碼 ------';
  btn.title = '手機搖桿配對碼，點開看手機網址與連接狀態';
  document.body.appendChild(btn);

  var panel = document.createElement('div');
  panel.id = 'flyPcPanel';
  var controllerUrl = new URL('controller.html', window.location.href).href;
  panel.innerHTML =
    '<div style="font-weight:700;font-size:16px">手機搖桿配對</div>' +
    '<div>手機打開下面網址，輸入配對碼：</div>' +
    '<div class="code" id="flyPcCode">------</div>' +
    '<div class="url"></div>' +
    '<div id="flyPcStatus">尚未啟動</div>' +
    '<button type="button" id="flyPcRegen">換一組配對碼</button> ' +
    '<button type="button" id="flyPcClose">關閉</button>';
  panel.querySelector('.url').textContent = controllerUrl;
  document.body.appendChild(panel);

  var codeEl = panel.querySelector('#flyPcCode');
  var statusEl = panel.querySelector('#flyPcStatus');

  function setStatus(text, connected) {
    statusEl.textContent = text;
    statusEl.style.color = connected ? '#4ade80' : '#fbbf24';
    btn.classList.toggle('on', !!connected);
    btn.textContent = connected ? '📱 已連接 ' + code : '配對碼 ' + (code || '------');
  }

  // ---------- 鍵盤事件 ----------
  function dispatchKey(type, codeName, key) {
    window.dispatchEvent(new KeyboardEvent(type, {
      code: codeName, key: key || codeName, bubbles: true, cancelable: true
    }));
  }
  function holdKey(codeName, key) {
    if (heldKeys[codeName]) return;
    heldKeys[codeName] = true;
    dispatchKey('keydown', codeName, key);
  }
  function releaseKey(codeName, key) {
    if (!heldKeys[codeName]) return;
    delete heldKeys[codeName];
    dispatchKey('keyup', codeName, key);
  }
  function tapKey(codeName, key) {
    dispatchKey('keydown', codeName, key);
    setTimeout(function () { dispatchKey('keyup', codeName, key); }, 90);
  }
  function releaseAll() {
    Object.keys(heldKeys).forEach(function (c) { releaseKey(c); });
  }

  // 依搖桿幅度決定某方向鍵是否該在這個脈衝週期按住（小幅度=間歇按住）
  function axisActive(value, phase) {
    var mag = Math.abs(value);
    if (mag < 0.15) return false;
    if (mag >= 0.55) return true;
    // 0.15~0.55 之間以 4 個相位做比例脈衝
    var duty = (mag - 0.15) / 0.4; // 0~1
    return (phase % 4) < Math.max(1, Math.round(duty * 4));
  }

  function applyState(state) {
    if (!state || typeof state !== 'object') return;
    lastState = state;
    var b = state.buttons || {};

    // 邊緣觸發：自動駕駛（P）與倍速循環（Tab）
    if (typeof state.autopilot === 'boolean' && state.autopilot !== prevAutopilot) {
      prevAutopilot = state.autopilot;
      tapKey('KeyP', 'p');
    }
    if (typeof state.speed === 'number' && [1,5,10,20].indexOf(state.speed) >= 0) {
      // 絕對同步：直接把遊戲倍速設成搖桿顯示的值，不靠 Tab 步進。
      // 舊版只送一次 Tab，自動駕駛中遊戲端會擋下切換、或遊戲重置倍速後，
      // 兩邊就脫同步（搖桿 20x、遊戲 1x）。每包都校正，冪等不累積誤差。
      // 只在搖桿倍速改變時套用（邊緣觸發）：若每包都校正，
      // 電腦端 Tab/按鈕改的倍速會被搖桿舊值在 50ms 內蓋回去。
      // 電腦端改倍速後會回傳同步搖桿顯示，兩邊仍一致。
      var speedChanged = state.speed !== prevSpeed;
      prevSpeed = state.speed;
      var gs = window.__flyState;
      if (speedChanged && gs && gs.simSpeed !== state.speed) {
        gs.simSpeed = state.speed;
        if (Array.isArray(gs.simSpeedOptions)) gs.speedOptionIndex = Math.max(0, gs.simSpeedOptions.indexOf(state.speed));
        var sb = document.getElementById('btnSimSpeed');
        if (sb) sb.textContent = '⏩ ' + state.speed + 'x';
      }
    }
    // 傳送技能：手機按一次計數 +1，這裡施放一次
    if (typeof state.teleport === 'number' && state.teleport !== prevTeleport) {
      prevTeleport = state.teleport;
      if (window.FlyTeleport) window.FlyTeleport.cast();
      else tapKey('KeyT', 't');
    }
    // 加速技能：手機按一次計數 +1，這裡施放一次
    if (typeof state.boost === 'number' && state.boost !== prevBoost) {
      prevBoost = state.boost;
      if (window.FlySanta) window.FlySanta.boost();
      else tapKey('KeyR', 'r');
    }
    // 邊緣觸發按鈕：襟翼 F、起落架 G、視角 V、煞車 Space（皆為切換型）、暫停 Escape
    var edgeMap = [
      ['triangle', 'KeyF', 'f'], ['square', 'KeyG', 'g'],
      ['circle', 'KeyV', 'v'], ['cross', 'Space', ' '],
      ['options', 'Escape', 'Escape']
    ];
    edgeMap.forEach(function (pair) {
      var now = !!b[pair[0]];
      if (now && !prevButtons[pair[0]]) tapKey(pair[1], pair[2]);
      prevButtons[pair[0]] = now;
    });

    applyAxes();
  }

  function applyAxes() {
    var s = lastState;
    if (!s) return;
    var b = s.buttons || {};
    var lx = Number(s.lx) || 0;
    var ly = Number(s.ly) || 0; // 手機端已處理 Y 反轉：ly>0 = 向下拉 = 抬頭
    var rx = Number(s.rx) || 0;
    var ry = Number(s.ry) || 0; // ry<0 = 右搖桿上推 = 加油門
    var phase = pulsePhase;

    // 左搖桿：滾轉（左右鍵）、俯仰（下=抬頭、上=低頭）
    setAxisKey('ArrowLeft', lx < 0 && axisActive(lx, phase));
    setAxisKey('ArrowRight', lx > 0 && axisActive(lx, phase));
    setAxisKey('ArrowDown', ly > 0 && axisActive(ly, phase));
    setAxisKey('ArrowUp', ly < 0 && axisActive(ly, phase));
    // 右搖桿 X / L1 / R1：方向舵 A/D
    setAxisKey('KeyA', !!b.l1 || (rx < 0 && axisActive(rx, phase)));
    setAxisKey('KeyD', !!b.r1 || (rx > 0 && axisActive(rx, phase)));
    // 右搖桿 Y / L2 / R2：油門 W/S
    setAxisKey('KeyW', !!b.r2 || (ry < 0 && axisActive(ry, phase)));
    setAxisKey('KeyS', !!b.l2 || (ry > 0 && axisActive(ry, phase)));
  }
  function setAxisKey(codeName, active) {
    if (active) holdKey(codeName); else releaseKey(codeName);
  }

  // 每秒回傳遊戲實際狀態，搖桿顯示與遊戲一致（電腦端按 Tab 也會同步）
  setInterval(function () {
    if (conn && conn.open && window.__flyState) {
      conn.send({ type: 'state', speed: window.__flyState.simSpeed, autopilot: !!window.__flyState.autopilot });
    }
  }, 1000);

  // 脈衝相位推進，讓小幅度搖桿間歇作用
  pulseTimer = setInterval(function () {
    pulsePhase = (pulsePhase + 1) % 4;
    if (conn && conn.open && lastState) applyAxes();
  }, 90);

  // ---------- PeerJS ----------
  function loadPeerJs() {
    return new Promise(function (resolve, reject) {
      if (window.Peer) return resolve();
      var i = 0;
      (function tryNext() {
        if (i >= PEERJS_CDNS.length) return reject(new Error('連接程式載入失敗，請檢查網路'));
        var script = document.createElement('script');
        script.src = PEERJS_CDNS[i++];
        script.onload = function () { window.Peer ? resolve() : tryNext(); };
        script.onerror = tryNext;
        document.head.appendChild(script);
      })();
    });
  }

  function randomCode() {
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  function startPeer(keepCode) {
    releaseAll();
    lastState = null;
    prevButtons = {};
    if (conn) { try { conn.close(); } catch (e) {} conn = null; }
    if (peer) { try { peer.destroy(); } catch (e) {} peer = null; }
    if (!keepCode || !code) code = randomCode();
    codeEl.textContent = '------'; // Peer 註冊成功前不顯示配對碼，避免手機輸入未註冊的碼被誤判遊戲未開啟
    btn.textContent = '配對碼 建立中…';
    setStatus('正在建立配對碼…', false);

    loadPeerJs().then(function () {
      peer = new window.Peer('fly-ricky-' + code, { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] } });
      peer.on('open', function () {
        codeEl.textContent = code;
        setStatus('等待手機連接…手機輸入上面配對碼', false);
      });
      peer.on('connection', function (c) {
        conn = c;
        c.on('open', function () {
          setStatus('手機已連接，可以開始飛了', true);
          c.send({ type: 'state', autopilot: prevAutopilot, speed: prevSpeed });
        });
        c.on('data', applyState);
        c.on('close', function () {
          releaseAll();
          lastState = null;
          setStatus('手機已斷線，等待重新連接…', false);
        });
        c.on('error', function () {
          releaseAll();
          setStatus('連接發生錯誤，請在手機重新連接', false);
        });
      });
      peer.on('disconnected', function () { setStatus('與連線伺服器斷線，自動重連中…配對碼不變', false); try { peer.reconnect(); } catch (e) { setTimeout(function () { startPeer(true); }, 2000); } });
      peer.on('error', function (err) {
        releaseAll();
        if (err && err.type === 'unavailable-id') {
          setStatus('配對碼被占用，自動換一組…', false);
          setTimeout(startPeer, 600);
        } else if (err && (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'socket-closed')) {
          setStatus('連線伺服器暫時連不上，3 秒後用同一組配對碼自動重試…', false);
          setTimeout(function () { startPeer(true); }, 3000);
        } else {
          setStatus('連接失敗：' + (err && err.type ? err.type : '未知錯誤') + '，請按「換一組配對碼」重試', false);
        }
      });
    }).catch(function (err) {
      setStatus(err.message + '，請按「換一組配對碼」重試', false);
    });
  }

  btn.addEventListener('click', function () {
    var opening = panel.style.display !== 'block';
    panel.style.display = opening ? 'block' : 'none';
    if (opening && !peer) startPeer();
  });
  // 一進遊戲就產生配對碼，直接顯示在右上角按鈕上，不用先點開
  startPeer();
  panel.querySelector('#flyPcClose').addEventListener('click', function () {
    panel.style.display = 'none';
  });
  panel.querySelector('#flyPcRegen').addEventListener('click', startPeer);
  window.addEventListener('beforeunload', releaseAll);

  // 自動載入傳送技能模組（不用改 index.html）
  var tpScript = document.createElement('script');
  tpScript.src = 'teleport-skill.js';
  document.head.appendChild(tpScript);
  var gzScript = document.createElement('script');
  gzScript.src = 'goal-zone.js';
  document.head.appendChild(gzScript);
  var scScript = document.createElement('script');
  scScript.src = 'sim-completion.js';
  document.head.appendChild(scScript);
  var santaScript = document.createElement('script');
  santaScript.src = 'santa-attack.js';
  document.head.appendChild(santaScript);
})();

'use strict';
// 瘋狂聖誕老公公 + 短暫加速：模擬追蹤丟禮物命中、加速三路徑與冷卻
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const root = path.join(__dirname, '..');
let failures = 0;
function check(name, ok) {
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name);
  if (!ok) failures++;
}

// --- 靜態檢查：三路徑接線 ---
const santaSrc = fs.readFileSync(path.join(root, 'santa-attack.js'), 'utf8');
const phoneSrc = fs.readFileSync(path.join(root, 'phone-controller.js'), 'utf8');
const ctrlSrc = fs.readFileSync(path.join(root, 'controller.html'), 'utf8');
check('R 鍵加速', santaSrc.includes("e.code === 'KeyR'"));
check('畫面加速按鈕', santaSrc.includes('🚀 加速 (R)') && santaSrc.includes("btn.addEventListener('click', boost)"));
check('手機搖桿加速按鈕', ctrlSrc.includes('id="btnBoost"') && ctrlSrc.includes('state.boost += 1'));
check('接收端套用搖桿加速', phoneSrc.includes('window.FlySanta.boost()'));
check('模組自動載入', phoneSrc.includes("santaScript.src = 'santa-attack.js'"));
check('聖誕提示繁中', santaSrc.includes('瘋狂聖誕老公公來了') && santaSrc.includes('被禮物砸中了'));

// --- 模擬執行 ---
function fakeEl() {
  return {
    style: {}, textContent: '', disabled: false, children: [],
    addEventListener(ev, fn) { (this._h = this._h || {})[ev] = fn; },
    appendChild(c) { this.children.push(c); return c; },
    getContext() { return { clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {} }; }
  };
}
const keyHandlers = [];
let rafCb = null;
const sceneChildren = [];
class V3 { constructor(x, y, z) { this.x = x || 0; this.y = y || 0; this.z = z || 0; } set(x, y, z) { this.x = x; this.y = y; this.z = z; } }
class Obj {
  constructor() { this.position = new V3(); this.rotation = { x: 0, y: 0, z: 0 }; this.scale = { setScalar() {} }; this.children = []; this.visible = true; this.parent = null; }
  add(c) { c.parent = this; this.children.push(c); }
  remove(c) { this.children = this.children.filter(x => x !== c); c.parent = null; }
  lookAt() {}
}
const state = {
  phase: 'FLIGHT', onGround: false, pos: new V3(0, 120, 0), heading: 0,
  pitch: 0, roll: 0, speed: 100, verticalSpeedMs: 0, simSpeed: 1
};
const sandbox = {
  console, setTimeout, setInterval: () => 0, clearTimeout, performance: { now: () => Date.now() },
  requestAnimationFrame: cb => { rafCb = cb; },
  document: { createElement: () => fakeEl(), head: fakeEl(), body: fakeEl() },
  THREE: {
    Group: Obj, Mesh: class extends Obj { constructor(g, m) { super(); } },
    BoxGeometry: class {}, SphereGeometry: class {}, ConeGeometry: class {},
    MeshLambertMaterial: class {}
  }
};
sandbox.window = {
  __flyState: state,
  __flyGame: { scene: { add(c) { c.parent = this; sceneChildren.push(c); }, remove(c) {} }, camera: { fov: 64, updateProjectionMatrix() {} } },
  innerWidth: 1200, innerHeight: 800,
  addEventListener: (ev, fn) => { if (ev === 'keydown') keyHandlers.push(fn); }
};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(santaSrc, sandbox);
const FlySanta = sandbox.window.FlySanta;
check('FlySanta 暴露', !!FlySanta);

// 加速路徑 1：R 鍵
const speedBefore = state.speed;
keyHandlers.forEach(fn => fn({ code: 'KeyR', repeat: false }));
// 跑幾幀讓加速推速度
for (let i = 0; i < 30; i++) { const cb = rafCb; rafCb = null; if (cb) cb(); }
check('R 鍵加速後速度上升', state.speed > speedBefore);
// 冷卻中再按不重複加速
check('加速/冷卻中 boost 回傳 false', FlySanta.boost() === false);

// 聖誕老公公出現與丟禮物
check('spawnNow 成功', FlySanta.spawnNow() === true);
const santaGroup = sceneChildren.find(c => c.children && c.children.length > 5);
check('雪橇模型加入場景', !!santaGroup);
// 禮物拋物線：初速瞄準預測位置，步進後應接近目標
const t = FlySanta._test;
const from = { x: 0, y: 130, z: 50 };
const target = { x: 0, y: 120, z: 0 };
const vel = t.giftVelocity(from, target, { x: 0, y: 0, z: -5 }, 2);
const gift = { pos: { ...from }, vel: { ...vel } };
for (let i = 0; i < 200; i++) t.stepGift(gift, 0.01);
const miss = Math.hypot(gift.pos.x - target.x, gift.pos.y - target.y, gift.pos.z - (target.z - 10));
check('禮物拋物線命中預測位置 (誤差 ' + miss.toFixed(2) + ')', miss < t.HIT_DIST_WORLD);

// 地面不出現、不加速
state.onGround = true;
check('地面 spawnNow 拒絕', FlySanta.spawnNow() === false);
state.onGround = false;

console.log(failures ? failures + ' FAILURES' : 'ALL PASS');
process.exit(failures ? 1 : 0);

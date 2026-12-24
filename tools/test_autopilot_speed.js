// 自動駕駛中更改倍速：Tab / 畫面按鈕 / 手機搖桿三條路徑
const fs = require('fs');
const assert = require('assert');
const index = fs.readFileSync(__dirname + '/../index.html', 'utf8');
const phone = fs.readFileSync(__dirname + '/../phone-controller.js', 'utf8');

// 1) Tab：自動駕駛攔截區必須放行 cycleSimSpeed
assert(/state\.autopilot && state\.phase === 'FLIGHT'[\s\S]{0,300}isActionPressed\('cycleSimSpeed'\)\) cycleSimSpeed\(\)/.test(index),
  '自動駕駛中 Tab 應可切換倍速');
// 2) 畫面倍速按鈕：不得被 autopilot 擋下
assert(!/btnSimSpeed'\)\.addEventListener\('click', \(\) => \{ if \(!state\.isLayoutEditing && !state\.autopilot\)/.test(index),
  '倍速按鈕不應被自動駕駛擋下');
assert(/btnSimSpeed'\)\.addEventListener\('click', \(\) => \{ if \(!state\.isLayoutEditing\) cycleSimSpeed\(\)/.test(index));
// 3) 手機搖桿：邊緣觸發套用，不每包蓋回電腦端改的倍速
assert(phone.includes('var speedChanged = state.speed !== prevSpeed'), '搖桿倍速應邊緣觸發');
assert(phone.includes('if (speedChanged && gs && gs.simSpeed !== state.speed)'), '只在搖桿改倍速時套用');

// 模擬：自動駕駛開啟，三條路徑依序切換，倍速同步且自動駕駛不中斷
const game = { autopilot: true, simSpeed: 1, simSpeedOptions: [1, 5, 10, 20], speedOptionIndex: 0 };
const cycle = () => { // Tab 與畫面按鈕共用 cycleSimSpeed
  game.speedOptionIndex = (game.speedOptionIndex + 1) % game.simSpeedOptions.length;
  game.simSpeed = game.simSpeedOptions[game.speedOptionIndex];
};
cycle(); assert.strictEqual(game.simSpeed, 5, 'Tab: 1x→5x');
cycle(); assert.strictEqual(game.simSpeed, 10, '按鈕: 5x→10x');
// 手機搖桿邊緣觸發
let prevSpeed = 10;
const phonePacket = (speed) => {
  const changed = speed !== prevSpeed; prevSpeed = speed;
  if (changed && game.simSpeed !== speed) {
    game.simSpeed = speed;
    game.speedOptionIndex = Math.max(0, game.simSpeedOptions.indexOf(speed));
  }
};
phonePacket(20); assert.strictEqual(game.simSpeed, 20, '搖桿: 10x→20x');
// 電腦 Tab 改回 1x，搖桿舊值 20 的重複封包不得蓋回
cycle(); assert.strictEqual(game.simSpeed, 1, 'Tab: 20x→1x');
phonePacket(20); phonePacket(20);
assert.strictEqual(game.simSpeed, 1, '搖桿重複封包不應蓋回電腦端倍速');
// 回傳同步後搖桿顯示 1x，再按搖桿切 5x
phonePacket(1); phonePacket(5);
assert.strictEqual(game.simSpeed, 5, '搖桿同步後可再切換');
assert.strictEqual(game.autopilot, true, '自動駕駛全程不中斷');
console.log('test_autopilot_speed PASS');

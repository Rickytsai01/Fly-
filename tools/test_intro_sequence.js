// 開場流程狀態機測試：開始 → 地圖 → 選模式 → 登機/快速/起飛/規劃
const assert = require('assert');
const { nextState } = require('../intro-sequence.js');

assert.strictEqual(nextState('START', 'start'), 'MAP');
assert.strictEqual(nextState('MAP', 'finish'), 'MODE');
assert.strictEqual(nextState('MAP', 'skip'), 'MODE');
assert.strictEqual(nextState('MODE', 'boarding'), 'BOARDING');
assert.strictEqual(nextState('MODE', 'quick'), 'QUICK');
assert.strictEqual(nextState('MODE', 'takeoff'), 'TAKEOFF');
assert.strictEqual(nextState('MODE', 'planning'), 'PLANNING');
assert.strictEqual(nextState('BOARDING', 'done'), 'DONE');
assert.strictEqual(nextState('QUICK', 'done'), 'DONE');
assert.strictEqual(nextState('TAKEOFF', 'done'), 'DONE');
// 非法事件不跳狀態（例如地圖段不能直接登機）
assert.strictEqual(nextState('MAP', 'boarding'), 'MAP');
assert.strictEqual(nextState('START', 'boarding'), 'START');
console.log('intro-sequence 狀態機測試通過');

// 天氣事件邏輯測試：進雲才強亂流/雷擊、雲外不觸發、鳥擊低空機率與嚴重度。
'use strict';
const assert = require('assert');
const W = require('../weather-events.js');

// 亂流：晴空無/輕、一般雲輕~中、CB 核心強~極端
assert.strictEqual(W.classifyTurbulence({ gustKts: 3, aglM: 2000 }).level, 0);
assert.strictEqual(W.classifyTurbulence({ gustKts: 14, aglM: 2000 }).level, 1);
assert.strictEqual(W.classifyTurbulence({ inCloud: true, gustKts: 4 }).level, 1);
assert.strictEqual(W.classifyTurbulence({ inCloud: true, gustKts: 12 }).level, 2);
assert.strictEqual(W.classifyTurbulence({ inCb: true, cbCoreFactor: 0.2 }).level, 2);
assert.strictEqual(W.classifyTurbulence({ inCb: true, cbCoreFactor: 0.55 }).level, 3);
assert.strictEqual(W.classifyTurbulence({ inCb: true, cbCoreFactor: 0.9 }).level, 4);
assert.strictEqual(W.classifyTurbulence({ inCb: true, cbCoreFactor: 0.9 }).label, '極端');
assert.ok(W.classifyTurbulence({ inCb: true, cbCoreFactor: 0.9 }).verticalMs >
          W.classifyTurbulence({ inCloud: true }).verticalMs);

// 雷擊：雲外為零，CB 內才有，冰點層附近最高
assert.strictEqual(W.lightningChancePerSecond({ inCloud: true }), 0);
assert.strictEqual(W.lightningChancePerSecond({}), 0);
assert.ok(W.lightningChancePerSecond({ inCb: true, cbCoreFactor: 0.8, tempC: 0 }) > 0.08);
assert.ok(W.lightningChancePerSecond({ inCb: true, cbCoreFactor: 0.8, tempC: 0 }) >
          W.lightningChancePerSecond({ inCb: true, cbCoreFactor: 0.8, tempC: -45 }));
assert.ok(W.lightningChancePerSecond({ nearCb: true }) > 0);
assert.ok(W.lightningChancePerSecond({ nearCb: true }) <
          W.lightningChancePerSecond({ inCb: true, cbCoreFactor: 0.8 }));

// 雷聲延遲隨距離增加
assert.ok(W.thunderDelaySeconds(3430) > W.thunderDelaySeconds(343));

// 鳥擊風險：機場附近低空最高，高空巡航趨近零
assert.ok(W.birdRiskFactor({ aglM: 100, distAirportKm: 2 }) > 0.9);
assert.ok(W.birdRiskFactor({ aglM: 600, distAirportKm: 6 }) > 0.25);
assert.ok(W.birdRiskFactor({ aglM: 3000, distAirportKm: 60 }) < 0.01);
assert.ok(W.birdRiskFactor({ aglM: 100, distAirportKm: 2 }) >
          W.birdRiskFactor({ aglM: 1200, distAirportKm: 30 }));

// 鳥擊嚴重度：速度與鳥重越大越嚴重，多數低速小鳥為輕微
assert.strictEqual(W.birdStrikeSeverity(70, 0.3).level, 'light');
assert.strictEqual(W.birdStrikeSeverity(250, 4.5).level, 'severe');
assert.ok(W.birdStrikeSeverity(160, 1.2).damage > W.birdStrikeSeverity(90, 0.4).damage);

// 由高程推導土地覆蓋
assert.strictEqual(W.deriveLandcoverClass(-5, 0), 5);   // 水
assert.strictEqual(W.deriveLandcoverClass(900, 0.5), 1); // 山坡森林
assert.strictEqual(W.deriveLandcoverClass(40, 0.02), 4); // 平坦低地建成區候選
assert.strictEqual(W.deriveLandcoverClass(200, 0.1), 3); // 農地
assert.strictEqual(W.deriveLandcoverClass(3200, 0.4), 6); // 高山裸岩

console.log('weather-events tests passed');

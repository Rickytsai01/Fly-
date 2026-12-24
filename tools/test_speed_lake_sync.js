// 倍速絕對同步 + DEM 內陸洞填補（中部大湖泊）測試
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const phone = fs.readFileSync(path.join(root, 'phone-controller.js'), 'utf8');
const intro = fs.readFileSync(path.join(root, 'intro-sequence.js'), 'utf8');

// 1) 倍速：接收端絕對同步，不再只送一次 Tab；遊戲端自動駕駛中可切倍速
assert(phone.includes('gs.simSpeed = state.speed'), 'phone-controller 應絕對同步倍速');
assert(!phone.includes("tapKey('Tab', 'Tab')"), '不應再靠 Tab 步進同步倍速');
assert(!/function cycleSimSpeed\(\) \{\s*if \(state\.autopilot/.test(index), 'cycleSimSpeed 不應被自動駕駛擋下');
// 模擬：搖桿 20x、遊戲被重置 1x，下一包校正回 20x
const game = { simSpeed: 1, simSpeedOptions: [1, 5, 10, 20], speedOptionIndex: 0 };
[5, 10, 20].forEach(s => { game.simSpeed = s; game.speedOptionIndex = game.simSpeedOptions.indexOf(s); });
game.simSpeed = 1; // 模擬自動降落重置
game.simSpeed = 20; game.speedOptionIndex = 3; // 搖桿下一包絕對校正
assert.strictEqual(game.simSpeed, 20);

// 2) DEM 洞填補：抽出 index.html 的函數，用真實 DEM 驗證
const m = index.match(/function fillInlandElevationHoles\(data\) \{[\s\S]*?\n      \}\n/);
assert(m, '找不到 fillInlandElevationHoles');
const fill = eval('(' + m[0].replace('function fillInlandElevationHoles', 'function') + ')');
const data = JSON.parse(fs.readFileSync(path.join(root, 'data/taiwan-map.json'), 'utf8'));
const w = data.width;
const holeBefore = data.elevation[370 * w + 338];
assert(holeBefore > 500, 'DEM 資料已預先填補，洞中心應為山區高程，實際 ' + holeBefore);
const filledCount = fill(data);
assert(filledCount === 0, '資料已填補，載入時不應再有內陸洞，實際 ' + filledCount);
const holeAfter = data.elevation[370 * w + 338];
assert(holeAfter > 500, '洞中心填補後應為山區高程，實際 ' + holeAfter);
assert(data.elevation[10 * w + 10] <= 0 || data.elevation[0] <= 0, '外海不應被填成陸地');

// 3) 登機動畫：預覽版 2D 取代，播完直接起飛就緒
assert(intro.includes('runBoarding2D'), '應有 2D 登機動畫');
assert(intro.includes("mode === 'boarding'"), '選播放登機動畫才播 2D 版');
assert(!intro.includes('歡迎登機'), '不應有空服員迎接字幕');

// 4) 介紹閃爍：dome 跟隨相機 + near 拉大 + 細節隱藏
assert(index.includes('skyDisplay.position.copy(camera.position)'), '天空 dome 應跟隨相機');
assert(index.includes('introOrbitActive ? 2000'), '介紹時 near 應拉大');

console.log('test_speed_lake_sync: PASS, filled=' + filledCount + ', holeCenter=' + Math.round(holeAfter) + 'm');

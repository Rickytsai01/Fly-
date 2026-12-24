// 機場真實地理位置 + 圓形盤子移除驗證
const fs = require('fs');
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
const intro = fs.readFileSync(__dirname + '/../intro-sequence.js', 'utf8');
const map = JSON.parse(fs.readFileSync(__dirname + '/../data/taiwan-map.json', 'utf8'));
let fail = 0;
function check(name, ok) { console.log((ok ? 'PASS' : 'FAIL') + ' ' + name); if (!ok) fail++; }

// 1) 圓形盤子（舊澎湖礁盤/馬公圓/白沙西嶼圓柱）已移除
check('無舊澎湖圓形礁盤 CircleGeometry(1450)', !/CircleGeometry\(1450/.test(html));
check('無舊馬公圓 CircleGeometry(780)', !/CircleGeometry\(780/.test(html));
check('無白沙/西嶼圓柱島', !/CylinderGeometry\(340|CylinderGeometry\(280/.test(html));

// 2) intro 標記 = DEM 真實座標（誤差 < 2 世界單位=20m）
const markerRe = /\{ code: '(\w+)', x: (-?\d+), z: (-?\d+), name:/g;
const markers = {};
let m;
while ((m = markerRe.exec(intro))) markers[m[1]] = { x: +m[2], z: +m[3] };
for (const ap of map.airports) {
  const mk = markers[ap.code];
  check(`標記 ${ap.code} 真實座標`, !!mk && Math.abs(mk.x - ap.x) < 2 && Math.abs(mk.z - ap.z) < 2);
}
check('松山 TSA 在台北盆地 (x~3198,z~84)', markers.TSA && Math.abs(markers.TSA.x - 3198) < 5 && Math.abs(markers.TSA.z - 84) < 5);

// 3) index.html AIRPORTS 初始座標 = 真實座標（不等 DEM 載入）
const expected = { RMQ: [-62146, 90235], HUN: [39129, 116840], MZG: [-163654, 166696], TTT: [-13181, 257479], KHH: [-90465, 277025] };
for (const [code, [x, z]] of Object.entries(expected)) {
  check(`AIRPORTS ${code} 真實座標`, html.includes(`x: ${x} * M_TO_WORLD, z: ${z} * M_TO_WORLD`));
}

// 4) 地理相對位置合理：澎湖在西邊海上、高雄西南、花蓮東岸、台東東南
check('澎湖在台灣西邊海上 (x 最西)', markers.MZG.x < markers.KHH.x && markers.MZG.x < -15000);
check('高雄西南沿海 (南端偏西)', markers.KHH.z > 26000 && markers.KHH.x < -8000);
check('花蓮東部海岸 (x 最東)', markers.HUN.x > markers.TSA.x && markers.HUN.x > 3000);
check('台東東南 (南端、x 近東岸)', markers.TTT.z > 24000 && markers.TTT.x > -3000);
check('台中中部西側', markers.RMQ.x < -5000 && markers.RMQ.z > 7000 && markers.RMQ.z < 11000);

// 5) TPE->HUN 距離約 123km（真實）
const d = Math.hypot(markers.HUN.x - markers.TPE.x, markers.HUN.z - markers.TPE.z) * 0.01;
check('TPE-HUN 距離 120-126km (' + d.toFixed(1) + ')', d > 120 && d < 126);

// 6) 直式螢幕鏡頭拉遠 + 標記不夾邊
check('直式 aspect 鏡頭拉遠', /1\.12 \/ aspect/.test(intro));
check('標記超出畫面隱藏不夾邊', /offscreen/.test(intro) && !/Math\.max\(64/.test(intro));

process.exit(fail ? 1 : 0);

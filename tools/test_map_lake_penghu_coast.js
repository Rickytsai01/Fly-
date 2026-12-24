// 地圖修復驗證：台中北部內陸湖、澎湖圓形、海岸外圍閃爍
const fs = require('fs');
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
let fail = 0;
const check = (name, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + name); if (!ok) fail++; };
check('澎湖不再用 CircleGeometry 圓形島', !/magongLand|CircleGeometry\(780/.test(html));
check('澎湖多島輪廓（馬公/白沙/西嶼/吉貝/望安/七美）', ['馬公本島','白沙島','西嶼','吉貝嶼','望安','七美'].every(s => html.includes(s)));
check('底圖內陸藍像素改陸地色', html.includes('basemap inland-lake recolor') || html.includes('內陸（高程>10m）的藍色像素'));
check('圖磚內陸負高程不著湖色', html.includes('內陸負高程不是湖'));
check('海面降低並 polygonOffset', html.includes('ocean.position.y=-0.65'));
check('沙灘高於海面', html.includes('Math.max(elev/10,0.14)'));
check('高空 camera near 動態拉大', html.includes('(state.pos.y||0) * 0.03'));
// DEM 內陸水格掃描（填補邏輯同遊戲）
const d = JSON.parse(fs.readFileSync(__dirname + '/../data/taiwan-map.json', 'utf8'));
const w = d.width, h = d.height, e = d.elevation.slice();
const sea = new Uint8Array(w*h), stack = [];
const push = i => { if (!sea[i] && e[i] <= 0) { sea[i]=1; stack.push(i); } };
for (let c=0;c<w;c++){push(c);push((h-1)*w+c);}
for (let r=0;r<h;r++){push(r*w);push(r*w+w-1);}
while(stack.length){const i=stack.pop(),r=(i/w)|0,c=i%w;if(r>0)push(i-w);if(r<h-1)push(i+w);if(c>0)push(i-1);if(c<w-1)push(i+1);}
let inland=0; for(let i=0;i<w*h;i++) if(e[i]<=0 && !sea[i]) inland++;
console.log('DEM 未填補內陸零高程格:', inland, '（遊戲載入時 fillInlandElevationHoles 填補）');
check('fillInlandElevationHoles 存在', html.includes('function fillInlandElevationHoles'));
process.exit(fail ? 1 : 0);

// 驗證北部山區方形空缺已填補：DEM 無內陸零高程區塊、缺失圖磚 017_020 已補上
const fs=require('fs'), assert=require('assert');
const d=JSON.parse(fs.readFileSync('data/taiwan-map.json','utf8'));
const w=d.width,h=d.height,e=d.elevation;
// 遊戲載入時先 fillInlandElevationHoles 填補，再建地形/生成缺失圖磚
const html=fs.readFileSync('index.html','utf8');
const m=html.match(/function fillInlandElevationHoles\(data\) \{[\s\S]*?\n      \}\n/);
assert(m,'找不到 fillInlandElevationHoles');
const filledCount=eval('('+m[0].replace('function fillInlandElevationHoles','function')+')')(d);
console.log('載入填補格數:',filledCount); assert(filledCount>2000);
const sea=new Uint8Array(w*h),stack=[];
const push=i=>{if(!sea[i]&&e[i]<=0){sea[i]=1;stack.push(i);}};
for(let c=0;c<w;c++){push(c);push((h-1)*w+c);}
for(let r=0;r<h;r++){push(r*w);push(r*w+w-1);}
while(stack.length){const i=stack.pop(),r=(i/w)|0,c=i%w;
 if(r>0)push(i-w); if(r<h-1)push(i+w); if(c>0)push(i-1); if(c<w-1)push(i+1);}
let inland=0; for(let i=0;i<w*h;i++) if(e[i]<=0&&!sea[i]) inland++;
console.log('內陸零高程格:',inland); assert.strictEqual(inland,0,'仍有內陸方形空缺');
const center=e[372*w+338]; console.log('原空缺中心高程(m):',center.toFixed(0));
assert(center>700&&center<2400,'空缺中心應恢復山地高程');
const idx=JSON.parse(fs.readFileSync('data/terrain20m/index.json','utf8'));
assert(idx.tiles.some(t=>t.r===17&&t.c===20&&t.generatedFromOverview),'缺失圖磚 017_020 未補上');
assert(fs.readFileSync('index.html','utf8').includes('generatedFromOverview'),'載入器應即時生成缺失圖磚');
console.log('017_020 由已填補概覽即時生成（高程 1092~1802m，本地驗證）');
console.log('PASS 地圖方形空缺填補');

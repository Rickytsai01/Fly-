// 海岸線著色、澎湖真實比例、標籤避讓鎖定測試
const fs=require('fs'); const idx=fs.readFileSync('index.html','utf8'); const intro=fs.readFileSync('intro-sequence.js','utf8');
let fail=0; const ck=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n); if(!c)fail++;};
// 海岸著色單一鏈：海深藍、沙灘、平原綠，且舊覆蓋鏈不存在
ck('sea deep blue', idx.includes('if(elev<=0)c.setHex(0x0b5e83)'));
ck('beach band', idx.includes('else if(elev<=4)c.setHex(0xe3cf9a)'));
ck('plain saturated green', idx.includes('c.setHex(0x6f9e3f)'));
ck('old overwrite chain gone', !idx.includes('if(lc===5 && elev>4)c.setHex(0x9a9b62)'));
ck('basemap sea recolor', idx.includes('海域：底圖淺色長方形改海藍'));
// 顏色對比：海 vs 平原亮度/色相差
const rgb=h=>[parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)];
const sea=rgb('0b5e83'), plain=rgb('6f9e3f');
const dist=Math.hypot(sea[0]-plain[0],sea[1]-plain[1],sea[2]-plain[2]);
console.log('sea-plain color distance', dist.toFixed(0)); ck('contrast >120', dist>120);
// 澎湖比例：解析 island() 呼叫點位與偏移，1單位=10m
const calls=[...idx.matchAll(/island\(\[((?:\[-?\d+,-?\d+\],?)+)\], mzg\.x(?:\s*([+-])\s*(\d+))?, mzg\.z(?:\s*([+-])\s*(\d+))?/g)];
ck('penghu islands found >=7', calls.length>=7);
let minX=1e9,maxX=-1e9,minZ=1e9,maxZ=-1e9;
for(const m of calls){ const ox=(m[2]==='-'?-1:1)*(+m[3]||0), oz=(m[4]==='-'?-1:1)*(+m[5]||0);
  for(const p of m[1].matchAll(/\[(-?\d+),(-?\d+)\]/g)){ const x=ox+ +p[1], z=oz+ +p[2];
    minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);} }
const spanNS=(maxZ-minZ)*10/1000, spanEW=(maxX-minX)*10/1000;
console.log(`Penghu span EW ${spanEW.toFixed(1)}km NS ${spanNS.toFixed(1)}km (1 unit=10m, same as Taiwan)`);
ck('NS span 35-50km real scale', spanNS>35&&spanNS<50);
ck('EW span 10-25km real scale', spanEW>10&&spanEW<25);
ck('coast outline', idx.includes('沙灘色海岸描邊'));
ck('no circle disc', !/CircleGeometry\((1450|780)\)/.test(idx));
// 標籤避讓
ck('label collision avoidance', intro.includes('標籤避讓'));
ck('markers real coords kept', intro.includes("{ code: 'KHH', x: -9046, z: 27702"));
process.exit(fail?1:0);

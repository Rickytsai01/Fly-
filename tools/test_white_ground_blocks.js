// 白色區塊回歸測試：海岸 20m 圖磚 nodata/0 高程不得著淺色浮在海面上。
const fs=require('fs'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
let fail=0; const ok=(c,m)=>{console.log((c?'PASS':'FAIL')+' '+m); if(!c)fail++;};
// 圖磚著色：<=0 當海沉下、低地飽和綠、舊淺色已移除
ok(!html.includes('let hex=0x8f9560'),'舊淺色預設 0x8f9560 已移除');
ok(html.includes('if(elevM<=0)hex=0x0b5e83'),'高程<=0 著海色');
ok(html.includes('pos[i*3+1]=-1.75'),'海域圖磚沉到海面(-0.65)之下');
ok(html.includes('else hex=0x6f9e3f'),'低地平原飽和綠與概覽一致');
// 模擬著色函數像素計數（海岸情境：nodata 經概覽填補後海面=0）
function oldHex(e){let h=0x8f9560; if(e<0)h=0x246d91; else if(e>80)h=0x66834d; return h;}
function newHex(e){let h; if(e<=0)h=0x0b5e83; else if(e<=2)h=0xe3cf9a; else if(e>80)h=0x3f7d3a; else h=0x6f9e3f; return h;}
const sample=[-5,0,0,0,1,10,50,200]; // 海/沙灘/平原/丘陵
const paleOld=sample.filter(e=>oldHex(e)===0x8f9560).length;
const paleNew=sample.filter(e=>newHex(e)===0x8f9560).length;
ok(paleOld>0 && paleNew===0,`淺色方塊像素模擬 ${paleOld} -> ${paleNew}`);
console.log(fail?'FAILURES '+fail:'ALL PASS'); process.exit(fail?1:0);

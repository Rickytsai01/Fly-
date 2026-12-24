// 開場介紹七座機場時序與澎湖區塊/圓形物件修復檢查
const fs=require('fs'), assert=require('assert');
const intro=fs.readFileSync('intro-sequence.js','utf8');
const index=fs.readFileSync('index.html','utf8');
const mapSec=Number(intro.match(/MAP_SECONDS = (\d+)/)[1]);
const codes=[...intro.matchAll(/code: '([A-Z]{3})', x: (-?\d+), z: (-?\d+)/g)].map(m=>m[1]);
assert.deepStrictEqual(codes,['TPE','TSA','RMQ','MZG','HUN','TTT','KHH'],'七座機場標記都要有座標');
const seg=(mapSec-0.8)/7;
assert(seg>=1.8,'每座機場介紹至少 1.8 秒，實際 '+seg.toFixed(2));
assert(0.8+6*seg<mapSec,'高雄介紹要在結束前開始');
assert(index.includes('window.__flyGame.airports = AIRPORTS'),'需暴露機場座標給標記投影');
assert(!index.includes('淺礁帶（不規則')&&index.includes('淺礁帶已移除'),'澎湖底下淺礁區塊應移除');
assert(!index.includes('ConeGeometry(420'),'綠島不應是圓錐');
assert(!index.includes('CircleGeometry(55'),'桃園圓池應改不規則形狀');
assert(!index.includes('shrubGeo=new THREE.SphereGeometry'),'灌木不應是圓球');
console.log('PASS intro airports/penghu; MAP_SECONDS='+mapSec+' 每座 '+seg.toFixed(2)+'s 高雄 '+(0.8+6*seg).toFixed(2)+'-'+mapSec+'s');

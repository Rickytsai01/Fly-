// Fly 天氣事件純邏輯：雲中亂流分級、雷擊機率、鳥擊風險/嚴重度、
// 以及由使用者 DEM 高程推導土地覆蓋（他的地圖檔只有高程，
// landcover 只有水/未知、建物 0 筆，因此以高程+坡度推導植被與聚落）。
// 瀏覽器與 Node 測試共用；不依賴 THREE 或 DOM。
(function (root) {
  'use strict';

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // 亂流分級（對齊現實 ICAO 描述）：0 無、1 輕、2 中、3 強、4 極端。
  // 現實邏輯：強亂流幾乎只出現在積雨雲（CB）內/附近；一般雲內多為輕到中；
  // 晴空只有陣風或低空地形效應造成的輕亂流。
  function classifyTurbulence(input) {
    var o = input || {};
    var gust = Math.max(0, o.gustKts || 0);
    var level = 0;
    if (o.inCb) {
      var core = clamp(o.cbCoreFactor == null ? 0.5 : o.cbCoreFactor, 0, 1);
      // CB 邊緣中亂流，核心強到極端（現實中 CB 核心可達極端亂流）。
      level = core > 0.72 ? 4 : (core > 0.38 ? 3 : 2);
    } else if (o.nearCb) {
      level = 2; // CB 附近外流/雲砧下中亂流
    } else if (o.inCloud) {
      level = gust > 9 ? 2 : 1; // 一般積雲輕亂流，陣風大時中
    } else if (gust > 12 || (o.aglM != null && o.aglM < 300 && gust > 7)) {
      level = 1; // 晴空/低空地形輕亂流
    }
    var labels = ['無', '輕', '中', '強', '極端'];
    // 各級垂直陣風振幅（m/s）與姿態擾動（rad），供物理層使用。
    var verticalMs = [0, 0.7, 1.8, 3.6, 6.0][level];
    var rollRad = [0, 0.015, 0.04, 0.09, 0.16][level];
    var speedKts = [0, 2, 5, 10, 18][level];
    return { level: level, label: labels[level], verticalMs: verticalMs, rollRad: rollRad, speedKts: speedKts };
  }

  // 雷擊每秒機率：只在 CB 內/緊鄰才有；現實中多數雷擊發生在
  // 冰點層附近（約 0°C 高度帶）與雲內強對流區，雲外晴空幾乎為零。
  function lightningChancePerSecond(input) {
    var o = input || {};
    if (!o.inCb && !o.nearCb) return 0;
    var core = clamp(o.cbCoreFactor == null ? 0.4 : o.cbCoreFactor, 0, 1);
    var base = o.inCb ? 0.05 + core * 0.10 : 0.012;
    // 溫度接近 0°C 的高度帶機率最高（現實統計）。
    if (o.tempC != null) {
      var band = Math.exp(-Math.pow((o.tempC - 0) / 14, 2));
      base *= 0.45 + 0.9 * band;
    }
    return clamp(base, 0, 0.22);
  }

  // 雷聲延遲：音速約 343 m/s，距離越遠越晚聽到（上限避免等太久）。
  function thunderDelaySeconds(distanceM) {
    return clamp((distanceM || 0) / 343, 0.15, 6);
  }

  // 鳥擊風險因子 0..1：現實統計絕大多數鳥擊在機場附近低空
  // （起飛爬升/進場，約 900 m AGL 以下），高空巡航幾乎不會遇到。
  function birdRiskFactor(input) {
    var o = input || {};
    var agl = o.aglM == null ? 9999 : o.aglM;
    var distAp = o.distAirportKm == null ? 999 : o.distAirportKm;
    var altFactor = agl < 150 ? 1 : agl < 450 ? 0.8 : agl < 900 ? 0.45 : agl < 1500 ? 0.12 : 0.02;
    var distFactor = distAp < 3 ? 1 : distAp < 8 ? 0.75 : distAp < 16 ? 0.4 : 0.15;
    return clamp(altFactor * distFactor, 0, 1);
  }

  // 鳥擊嚴重度：動能隨相對速度平方與鳥體重增加。
  // 回傳 damage 0..1 與等級；現實中多數鳥擊僅輕微損傷，
  // 大型鳥高速撞擊才可能引擎失效。
  function birdStrikeSeverity(speedKts, birdMassKg) {
    var v = Math.max(0, speedKts || 0) * 0.514444; // m/s
    var m = Math.max(0.05, birdMassKg || 0.4);
    var energyKJ = 0.5 * m * v * v / 1000;
    var damage = clamp(energyKJ / 9, 0.04, 1);
    var level = damage >= 0.72 ? 'severe' : damage >= 0.34 ? 'medium' : 'light';
    return { energyKJ: energyKJ, damage: damage, level: level };
  }

  // 由 DEM 高程+坡度推導土地覆蓋類別（與既有 landcover 編碼一致）：
  // 0 未知、1 森林、2 灌木/草地、3 農地、4 建成區、5 水、6 裸岩。
  // 只用使用者地圖檔的高程，不引入外來資料。
  function deriveLandcoverClass(elevM, slope) {
    if (!Number.isFinite(elevM) || elevM <= 0.5) return 5;
    var s = Math.abs(slope || 0);
    if (elevM > 2600 || s > 1.15) return 6;
    if (elevM >= 70 && s > 0.10) return 1;      // 山坡地森林
    if (elevM >= 25 && s > 0.22) return 1;
    if (elevM < 160 && s <= 0.06) return 4;     // 平坦低地：聚落/建成區候選
    if (elevM < 350 && s <= 0.16) return 3;     // 低地緩坡：農地
    return 2;
  }

  var api = {
    classifyTurbulence: classifyTurbulence,
    lightningChancePerSecond: lightningChancePerSecond,
    thunderDelaySeconds: thunderDelaySeconds,
    birdRiskFactor: birdRiskFactor,
    birdStrikeSeverity: birdStrikeSeverity,
    deriveLandcoverClass: deriveLandcoverClass
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FlyWeatherEvents = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 天体計算コア ===== */
const D2R = Math.PI/180, R2D = 180/Math.PI;
const AU_KM = 149597870.7, ER_KM = 6378.14;
function rev(x){ x = x % 360; return x < 0 ? x+360 : x; }
function sind(x){ return Math.sin(x*D2R); }
function cosd(x){ return Math.cos(x*D2R); }
function tand(x){ return Math.tan(x*D2R); }
function jdFromDate(d){ return d.getTime()/86400000 + 2440587.5; }
function dateFromJD(jd){ return new Date((jd - 2440587.5)*86400000); }
// ΔT（2026年ごろ、秒）
function deltaT(){ return 72.0; }

/* --- 太陽（Meeus 25章） --- */
function sunEcl(T){
  const L0 = 280.46646 + 36000.76983*T + 0.0003032*T*T;
  const M  = 357.52911 + 35999.05029*T - 0.0001537*T*T;
  const e  = 0.016708634 - 0.000042037*T - 0.0000001267*T*T;
  const C  = (1.914602 - 0.004817*T - 0.000014*T*T)*sind(M)
           + (0.019993 - 0.000101*T)*sind(2*M) + 0.000289*sind(3*M);
  const trueLong = L0 + C, v = M + C;
  const R = 1.000001018*(1-e*e)/(1+e*cosd(v));
  const Om = 125.04 - 1934.136*T;
  const lam = trueLong - 0.00569 - 0.00478*sind(Om);
  return { lon: rev(lam), lat: 0, dist: R, trueLon: rev(trueLong) };
}

/* --- 惑星：JPL近似軌道要素（Standish, 1800-2050） --- */
const PL = {
  mercury:[0.38709927,0.00000037, 0.20563593,0.00001906, 7.00497902,-0.00594749, 252.25032350,149472.67411175, 77.45779628,0.16047689, 48.33076593,-0.12534081],
  venus:  [0.72333566,0.00000390, 0.00677672,-0.00004107, 3.39467605,-0.00078890, 181.97909950,58517.81538729, 131.60246718,0.00268329, 76.67984255,-0.27769418],
  earth:  [1.00000261,0.00000562, 0.01671123,-0.00004392,-0.00001531,-0.01294668, 100.46457166,35999.37244981, 102.93768193,0.32327364, 0.0,0.0],
  mars:   [1.52371034,0.00001847, 0.09339410,0.00007882, 1.84969142,-0.00813131, -4.55343205,19140.30268499, -23.94362959,0.44441088, 49.55953891,-0.29257343],
  jupiter:[5.20288700,-0.00011607,0.04838624,-0.00013253,1.30439695,-0.00183714, 34.39644051,3034.74612775, 14.72847983,0.21252668, 100.47390909,0.20469106],
  saturn: [9.53667594,-0.00125060,0.05386179,-0.00050991,2.48599187,0.00193609, 49.95424423,1222.49362201, 92.59887831,-0.41897216, 113.66242448,-0.28867794],
  uranus: [19.18916464,-0.00196176,0.04725744,-0.00004397,0.77263783,-0.00242939,313.23810451,428.48202785, 170.95427630,0.40805281, 74.01692503,0.04240589],
  neptune:[30.06992276,0.00026291, 0.00859048,0.00005105, 1.77004347,0.00035372,-55.12002969,218.45945325, 44.96476227,-0.32241464, 131.78422574,-0.00508664]
};
/* 日心黄道直交座標（J2000） */
function helio(name, T){
  const p = PL[name];
  const a = p[0]+p[1]*T, e = p[2]+p[3]*T, I = p[4]+p[5]*T;
  const L = p[6]+p[7]*T, w = p[8]+p[9]*T, O = p[10]+p[11]*T;
  const M0 = rev(L - w), om = w - O;
  let M = M0 > 180 ? M0-360 : M0;
  let E = M + e*R2D*sind(M);
  for(let i=0;i<12;i++){
    const dM = M - (E - e*R2D*sind(E));
    E += dM/(1 - e*cosd(E));
  }
  const xp = a*(cosd(E)-e), yp = a*Math.sqrt(1-e*e)*sind(E);
  const co=cosd(om), so=sind(om), cO=cosd(O), sO=sind(O), cI=cosd(I), sI=sind(I);
  return {
    x: (co*cO - so*sO*cI)*xp + (-so*cO - co*sO*cI)*yp,
    y: (co*sO + so*cO*cI)*xp + (-so*sO + co*cO*cI)*yp,
    z: (so*sI)*xp + (co*sI)*yp,
    a:a, e:e
  };
}
/* 地心黄道座標（日時の分点に簡易歳差補正） */
function planetEcl(name, T){
  const E0 = helio('earth', T);
  let tau = 0, g;
  for(let i=0;i<2;i++){
    const P = helio(name, T - tau/36525);
    const dx=P.x-E0.x, dy=P.y-E0.y, dz=P.z-E0.z;
    g = {x:dx,y:dy,z:dz,d:Math.sqrt(dx*dx+dy*dy+dz*dz)};
    tau = g.d*0.0057755183; // 光行時（日）
  }
  const lon = rev(Math.atan2(g.y,g.x)*R2D + 1.396971*T + 0.0003086*T*T);
  const lat = Math.atan2(g.z, Math.hypot(g.x,g.y))*R2D;
  const P0 = helio(name, T);
  return { lon:lon, lat:lat, dist:g.d, rHelio:Math.hypot(P0.x,P0.y,P0.z) };
}

/* --- 月（Meeus 47章 ELP2000 打切り級数） --- */
const ML=[[0,0,1,0,6288774,-20905355],[2,0,-1,0,1274027,-3699111],[2,0,0,0,658314,-2955968],
[0,0,2,0,213618,-569925],[0,1,0,0,-185116,48888],[0,0,0,2,-114332,-3149],[2,0,-2,0,58793,246158],
[2,-1,-1,0,57066,-152138],[2,0,1,0,53322,-170733],[2,-1,0,0,45758,-204586],[0,1,-1,0,-40923,-129620],
[1,0,0,0,-34720,108743],[0,1,1,0,-30383,104755],[2,0,0,-2,15327,10321],[0,0,1,2,-12528,0],
[0,0,1,-2,10980,79661],[4,0,-1,0,10675,-34782],[0,0,3,0,10034,-23210],[4,0,-2,0,8548,-21636],
[2,1,-1,0,-7888,24208],[2,1,0,0,-6766,30824],[1,0,-1,0,-5163,-8379],[1,1,0,0,4987,-16675],
[2,-1,1,0,4036,-12831],[2,0,2,0,3994,-10445],[4,0,0,0,3861,-11650],[2,0,-3,0,3665,14403],
[0,1,-2,0,-2689,-7003],[2,0,-1,2,-2602,0],[2,-1,-2,0,2390,10056],[1,0,1,0,-2348,6322],
[2,-2,0,0,2236,-9884],[0,1,2,0,-2120,5751],[0,2,0,0,-2069,0],[2,-2,-1,0,2048,-4950],
[2,0,1,-2,-1773,4130],[2,0,0,2,-1595,0],[4,-1,-1,0,1215,-3958],[0,0,2,2,-1110,0],
[3,0,-1,0,-892,3258],[2,1,1,0,-810,2616],[4,-1,-2,0,759,-1897],[0,2,-1,0,-713,-2117],
[2,2,-1,0,-700,2354],[2,1,-2,0,691,0],[2,-1,0,-2,596,0],[4,0,1,0,549,-1423],[0,0,4,0,537,-1117],
[4,-1,0,0,520,-1571],[1,0,-2,0,-487,-1739],[2,1,0,-2,-399,0],[0,0,2,-2,-381,-4421],
[1,1,1,0,351,0],[3,0,-2,0,-340,0],[4,0,-3,0,330,0],[2,-1,2,0,327,0],[0,2,1,0,-323,1165],
[1,1,-1,0,299,0],[2,0,3,0,294,0],[2,0,-1,-2,0,8752]];
const MB=[[0,0,0,1,5128122],[0,0,1,1,280602],[0,0,1,-1,277693],[2,0,0,-1,173237],[2,0,-1,1,55413],
[2,0,-1,-1,46271],[2,0,0,1,32573],[0,0,2,1,17198],[2,0,1,-1,9266],[0,0,2,-1,8822],[2,-1,0,-1,8216],
[2,0,-2,-1,4324],[2,0,1,1,4200],[2,1,0,-1,-3359],[2,-1,-1,1,2463],[2,-1,0,1,2211],[2,-1,-1,-1,2065],
[0,1,-1,-1,-1870],[4,0,-1,-1,1828],[0,1,0,1,-1794],[0,0,0,3,-1749],[0,1,-1,1,-1565],[1,0,0,1,-1491],
[0,1,1,1,-1475],[0,1,1,-1,-1410],[0,1,0,-1,-1344],[1,0,0,-1,-1335],[0,0,3,1,1107],[4,0,0,-1,1021],
[4,0,-1,1,833],[0,0,1,-3,777],[4,0,-2,1,671],[2,0,0,-3,607],[2,0,2,-1,596],[2,-1,1,-1,491],
[2,0,-2,1,-451],[0,0,3,-1,439],[2,0,2,1,422],[2,0,-3,-1,421],[2,1,-1,1,-366],[2,1,0,1,-351],
[4,0,0,1,331],[2,-1,1,1,315],[2,-2,0,-1,302],[0,0,1,3,-283],[2,1,1,-1,-229],[1,1,0,-1,223],
[1,1,0,1,223],[0,1,-2,-1,-220],[2,1,-1,-1,-220],[1,0,1,1,-185],[2,-1,-2,-1,181],[0,1,2,1,-177],
[4,0,-2,-1,176],[4,-1,-1,-1,166],[1,0,1,-1,-164],[4,0,1,-1,132],[1,0,-1,-1,-119],[4,-1,0,-1,115],
[2,-2,0,1,107]];
function moonEcl(T){
  const Lp = 218.3164477 + 481267.88123421*T - 0.0015786*T*T + T*T*T/538841 - T*T*T*T/65194000;
  const D  = 297.8501921 + 445267.1114034*T - 0.0018819*T*T + T*T*T/545868 - T*T*T*T/113065000;
  const M  = 357.5291092 + 35999.0502909*T - 0.0001536*T*T + T*T*T/24490000;
  const Mp = 134.9633964 + 477198.8675055*T + 0.0087414*T*T + T*T*T/69699 - T*T*T*T/14712000;
  const F  =  93.2720950 + 483202.0175233*T - 0.0036539*T*T - T*T*T/3526000 + T*T*T*T/863310000;
  const A1 = 119.75 + 131.849*T, A2 = 53.09 + 479264.290*T, A3 = 313.45 + 481266.484*T;
  const E = 1 - 0.002516*T - 0.0000074*T*T;
  let sl=0, sr=0, sb=0;
  for(const t of ML){
    const arg = t[0]*D + t[1]*M + t[2]*Mp + t[3]*F;
    const f = Math.abs(t[1])===1 ? E : (Math.abs(t[1])===2 ? E*E : 1);
    sl += t[4]*f*sind(arg); sr += t[5]*f*cosd(arg);
  }
  for(const t of MB){
    const arg = t[0]*D + t[1]*M + t[2]*Mp + t[3]*F;
    const f = Math.abs(t[1])===1 ? E : (Math.abs(t[1])===2 ? E*E : 1);
    sb += t[4]*f*sind(arg);
  }
  sl += 3958*sind(A1) + 1962*sind(Lp-F) + 318*sind(A2);
  sb += -2235*sind(Lp) + 382*sind(A3) + 175*sind(A1-F) + 175*sind(A1+F)
      + 127*sind(Lp-Mp) - 115*sind(Lp+Mp);
  return { lon: rev(Lp + sl/1e6), lat: sb/1e6, distKm: 385000.56 + sr/1000 };
}

/* --- 座標変換 --- */
function obliquity(T){ return 23.439291 - 0.0130042*T - 1.64e-7*T*T + 5.04e-7*T*T*T; }
function eclToEq(lon, lat, eps){
  const cb=cosd(lat), x=cb*cosd(lon), y=cb*sind(lon), z=sind(lat);
  const ce=cosd(eps), se=sind(eps);
  const y2 = y*ce - z*se, z2 = y*se + z*ce;
  return { ra: rev(Math.atan2(y2, x)*R2D), dec: Math.asin(z2)*R2D };
}
function eqToEcl(ra, dec, eps){
  const cd=cosd(dec), x=cd*cosd(ra), y=cd*sind(ra), z=sind(dec);
  const ce=cosd(eps), se=sind(eps);
  const y2 = y*ce + z*se, z2 = -y*se + z*ce;
  return { lon: rev(Math.atan2(y2, x)*R2D), lat: Math.asin(z2)*R2D };
}
function gmst(jd){
  const T = (jd-2451545.0)/36525;
  return rev(280.46061837 + 360.98564736629*(jd-2451545.0) + 0.000387933*T*T - T*T*T/38710000);
}
function altaz(ra, dec, lst, lat){
  const H = rev(lst - ra);
  const alt = Math.asin(sind(lat)*sind(dec) + cosd(lat)*cosd(dec)*cosd(H))*R2D;
  const az  = rev(Math.atan2(-cosd(dec)*sind(H), cosd(lat)*sind(dec) - sind(lat)*cosd(dec)*cosd(H))*R2D);
  return { alt, az, H };
}
function refract(alt){ // 見かけの高度（大気差）
  if(alt < -2) return alt;
  const R = 1.02/tand(alt + 10.3/(alt+5.11))/60;
  return alt + R;
}
/* 月の地心→地平（視差補正込み） */
function moonTopo(ra, dec, distKm, lst, lat, elevM){
  const u = Math.atan(0.99664719*tand(lat))*R2D;
  const H = (elevM||0)/ER_KM/1000;
  const rsp = 0.99664719*sind(u) + H*sind(lat);
  const rcp = cosd(u) + H*cosd(lat);
  const d = distKm/ER_KM;
  const bx = d*cosd(dec)*cosd(ra), by = d*cosd(dec)*sind(ra), bz = d*sind(dec);
  const ox = rcp*cosd(lst), oy = rcp*sind(lst), oz = rsp;
  const x=bx-ox, y=by-oy, z=bz-oz;
  const dist = Math.hypot(x,y,z);
  return { ra: rev(Math.atan2(y,x)*R2D), dec: Math.asin(z/dist)*R2D, distKm: dist*ER_KM };
}

/* --- 天体一覧の計算 --- */
const BODIES = [
  {k:'sun',   ja:'太陽',    col:'#ffd24a'},
  {k:'moon',  ja:'月',      col:'#e8e6df'},
  {k:'mercury',ja:'水星',   col:'#b7a9a0'},
  {k:'venus', ja:'金星',    col:'#f6e7b4'},
  {k:'mars',  ja:'火星',    col:'#e2704a'},
  {k:'jupiter',ja:'木星',   col:'#e8c38a'},
  {k:'saturn',ja:'土星',    col:'#e9d9a8'},
  {k:'uranus',ja:'天王星',  col:'#9fd8e0'},
  {k:'neptune',ja:'海王星', col:'#7b9ae0'}
];
function magnitude(k, r, dl, i){
  switch(k){
    case 'mercury': return 5*Math.log10(r*dl) - 0.42 + 0.0380*i - 0.000273*i*i + 0.000002*i*i*i;
    case 'venus':   return 5*Math.log10(r*dl) - 4.40 + 0.0009*i + 0.000239*i*i - 0.00000065*i*i*i;
    case 'mars':    return 5*Math.log10(r*dl) - 1.52 + 0.016*i;
    case 'jupiter': return 5*Math.log10(r*dl) - 9.40 + 0.005*i;
    case 'saturn':  return 5*Math.log10(r*dl) - 8.88;
    case 'uranus':  return 5*Math.log10(r*dl) - 7.19;
    case 'neptune': return 5*Math.log10(r*dl) - 6.87;
    default: return null;
  }
}
/* jd は UT。観測地 lat/lon（東経+）、elev m */
function computeAll(jd, lat, lon, elev){
  const Ttt = (jd + deltaT()/86400 - 2451545.0)/36525;
  const eps = obliquity(Ttt);
  const lst = rev(gmst(jd) + lon);
  const sun = sunEcl(Ttt);
  const sEq = eclToEq(sun.lon, 0, eps);
  const sAA = altaz(sEq.ra, sEq.dec, lst, lat);
  const out = { jd, lst, eps, sunAlt: sAA.alt, bodies: {} };

  for(const b of BODIES){
    let e, eq, aa, distAU, rHelio = null, topo = null;
    if(b.k === 'sun'){
      e = sun; distAU = sun.dist;
      eq = sEq; aa = sAA;
    } else if(b.k === 'moon'){
      e = moonEcl(Ttt);
      const geo = eclToEq(e.lon, e.lat, eps);
      topo = moonTopo(geo.ra, geo.dec, e.distKm, lst, lat, elev);
      eq = topo; distAU = e.distKm/AU_KM;
      aa = altaz(eq.ra, eq.dec, lst, lat);
    } else {
      e = planetEcl(b.k, Ttt);
      rHelio = e.rHelio; distAU = e.dist;
      eq = eclToEq(e.lon, e.lat, eps);
      aa = altaz(eq.ra, eq.dec, lst, lat);
    }
    // 離角・位相
    const psi = Math.acos(Math.max(-1,Math.min(1, cosd(e.lat||0)*cosd(e.lon - sun.lon))))*R2D;
    let phaseAngle = null, illum = null, mag = null;
    if(b.k === 'moon'){
      const D = e.distKm/AU_KM;
      phaseAngle = Math.atan2(sun.dist*sind(psi), D - sun.dist*cosd(psi))*R2D;
      illum = (1+cosd(phaseAngle))/2;
    } else if(b.k !== 'sun'){
      const cosPA = (rHelio*rHelio + distAU*distAU - sun.dist*sun.dist)/(2*rHelio*distAU);
      phaseAngle = Math.acos(Math.max(-1,Math.min(1,cosPA)))*R2D;
      illum = (1+cosd(phaseAngle))/2;
      mag = magnitude(b.k, rHelio, distAU, phaseAngle);
    }
    out.bodies[b.k] = {
      key:b.k, ja:b.ja, col:b.col,
      lon:e.lon, lat:e.lat||0, ra:eq.ra, dec:eq.dec,
      alt:aa.alt, altApp:refract(aa.alt), az:aa.az, H:aa.H,
      distAU, distKm: b.k==='moon'? e.distKm : distAU*AU_KM, geoKm: b.k==='moon'? e.distKm : null,
      rHelio, elong: psi, phaseAngle, illum, mag
    };
  }
  // 月の輝面の向き
  const m = out.bodies.moon, s = out.bodies.sun;
  const dRA = (s.ra - m.ra)*D2R;
  m.limbPA = rev(Math.atan2(cosd(s.dec)*Math.sin(dRA),
       sind(s.dec)*cosd(m.dec) - cosd(s.dec)*sind(m.dec)*Math.cos(dRA))*R2D);
  m.parallactic = Math.atan2(sind(m.H), tand(lat)*cosd(m.dec) - sind(m.dec)*cosd(m.H))*R2D;
  m.waxing = rev(m.lon - s.lon) < 180;
  m.phaseFrac = rev(m.lon - s.lon)/360; // 0=新月 0.5=満月
  return out;
}


/* --- 主要な恒星（J2000 赤経・赤緯、等級） --- */
const STARS = [
  ["sirius","シリウス","おおいぬ座",101.2872,-16.7161,-1.44,"冬の大三角"],
  ["canopus","カノープス","りゅうこつ座",95.988,-52.6957,-0.62,"南の低い空"],
  ["arcturus","アークトゥルス","うしかい座",213.9153,19.1824,-0.05,"春の大三角"],
  ["vega","ベガ","こと座",279.2347,38.7837,0.03,"織姫星・夏の大三角"],
  ["capella","カペラ","ぎょしゃ座",79.1723,45.998,0.08,"冬のダイヤモンド"],
  ["rigel","リゲル","オリオン座",78.6345,-8.2016,0.18,"冬のダイヤモンド"],
  ["procyon","プロキオン","こいぬ座",114.8255,5.225,0.4,"冬の大三角"],
  ["betelgeuse","ベテルギウス","オリオン座",88.7929,7.4071,0.45,"冬の大三角"],
  ["altair","アルタイル","わし座",297.6958,8.8683,0.76,"彦星・夏の大三角"],
  ["aldebaran","アルデバラン","おうし座",68.9802,16.5093,0.87,"冬のダイヤモンド"],
  ["spica","スピカ","おとめ座",201.2982,-11.1613,0.98,"春の大三角"],
  ["antares","アンタレス","さそり座",247.3519,-26.432,1.06,"夏の赤い星"],
  ["pollux","ポルックス","ふたご座",116.329,28.0262,1.16,"冬のダイヤモンド"],
  ["fomalhaut","フォーマルハウト","みなみのうお座",344.4127,-29.6222,1.17,"秋の一つ星"],
  ["deneb","デネブ","はくちょう座",310.358,45.2803,1.25,"夏の大三角"],
  ["regulus","レグルス","しし座",152.093,11.9672,1.36,"獅子の心臓"],
  ["adhara","アダラ","おおいぬ座",104.6565,-28.9721,1.5,""],
  ["castor","カストル","ふたご座",113.6494,31.8883,1.58,"双子の兄"],
  ["shaula","シャウラ","さそり座",263.4022,-37.1038,1.62,"さそりの尾"],
  ["bellatrix","ベラトリックス","オリオン座",81.2828,6.3497,1.64,""],
  ["elnath","エルナト","おうし座",81.573,28.6074,1.65,""],
  ["alnitak","アルニタク","オリオン座",85.1897,-1.9426,1.74,"三つ星（東）"],
  ["alnilam","アルニラム","オリオン座",84.0534,-1.2019,1.69,"三つ星（中央）"],
  ["mintaka","ミンタカ","オリオン座",83.0017,-0.2991,2.25,"三つ星（西）"],
  ["saiph","サイフ","オリオン座",86.9391,-9.6696,2.07,""],
  ["polaris","北極星","こぐま座",37.9545,89.2641,1.97,"ほぼ真北・動かない"],
  ["kochab","コカブ","こぐま座",222.6764,74.1555,2.07,""],
  ["dubhe","ドゥーベ","おおぐま座",165.932,61.751,1.81,"北斗七星・ますの先"],
  ["alioth","アリオト","おおぐま座",193.5073,55.9598,1.76,"北斗七星"],
  ["alkaid","アルカイド","おおぐま座",206.8852,49.3133,1.85,"北斗七星・柄の端"],
  ["mizar","ミザール","おおぐま座",200.9814,54.9254,2.23,"北斗七星・二重星"],
  ["schedar","シェダル","カシオペヤ座",10.1268,56.5373,2.24,"Wの形"],
  ["caph","カフ","カシオペヤ座",2.2945,59.1498,2.28,"Wの形"],
  ["mirfak","ミルファク","ペルセウス座",51.0807,49.8612,1.79,""],
  ["algol","アルゴル","ペルセウス座",47.0422,40.9556,2.09,"明るさが変わる星"],
  ["hamal","ハマル","おひつじ座",31.7934,23.4624,2.01,""],
  ["alpheratz","アルフェラッツ","アンドロメダ座",2.0969,29.0904,2.07,"ペガススの四辺形"],
  ["mirach","ミラク","アンドロメダ座",17.433,35.6206,2.07,""],
  ["almach","アルマク","アンドロメダ座",30.9748,42.3297,2.1,""],
  ["denebola","デネボラ","しし座",177.2649,14.5721,2.14,"春の大三角"],
  ["algieba","アルギエバ","しし座",154.9931,19.8415,2.01,""],
  ["alphard","アルファルド","うみへび座",141.8968,-8.6586,1.99,""],
  ["alhena","アルヘナ","ふたご座",99.4279,16.3993,1.93,""],
  ["menkalinan","メンカリナン","ぎょしゃ座",89.8822,44.9474,1.9,""],
  ["kaus-australis","カウス・アウストラリス","いて座",276.043,-34.3846,1.79,"南斗六星"],
  ["nunki","ヌンキ","いて座",283.8164,-26.2967,2.05,""],
  ["alphecca","アルフェッカ","かんむり座",233.672,26.7147,2.22,""],
  ["rasalhague","ラス・アルハゲ","へびつかい座",263.7336,12.56,2.08,""],
  ["eltanin","エルタニン","りゅう座",269.1515,51.4889,2.24,""],
  ["sadr","サドル","はくちょう座",305.5571,40.2567,2.23,""],
  ["alcyone","すばる（プレアデス星団）","おうし座",56.8712,24.1051,1.6,"肉眼で6個ほど"],
  ["diphda","ディフダ","くじら座",10.8974,-17.9866,2.04,""],
  ["wezen","ウェズン","おおいぬ座",107.0979,-26.3932,1.83,""],
  ["mirzam","ミルザム","おおいぬ座",95.6749,-17.9559,1.98,""],
];
const STAR_MAP = {};
for(const s of STARS) STAR_MAP[s[0]] = s;
/* 恒星の位置（J2000→当日の分点へ簡易歳差補正） */
function starAt(key, jd, lat, lon){
  const st = STAR_MAP[key]; if(!st) return null;
  const T = (jd + deltaT()/86400 - 2451545.0)/36525;
  const e0 = eqToEcl(st[3], st[4], 23.4392911);
  const lam = e0.lon + 1.396971*T + 0.0003086*T*T;
  const eq = eclToEq(lam, e0.lat, obliquity(T));
  const aa = altaz(eq.ra, eq.dec, rev(gmst(jd) + lon), lat);
  return { key:st[0], ja:st[1], constellation:st[2], ra:eq.ra, dec:eq.dec,
           mag:st[5], note:st[6], alt:aa.alt, altApp:refract(aa.alt), az:aa.az, H:aa.H,
           col:starColor(st[5]) };
}
function starColor(mag){ return mag < 0.5 ? '#ffffff' : mag < 1.5 ? '#eef2ff' : '#cfd8f5'; }

/* --- 出没・南中（軽量スキャン＋二分法） --- */
function h0For(k){ return k==='sun' ? -0.833 : (k==='moon' ? 0.125 : -0.5667); }
/* 1天体だけの高度・時角（高速） */
function bodyAt(key, jd, lat, lon, elev){
  if(key.indexOf('star:') === 0){
    const r = starAt(key.slice(5), jd, lat, lon);
    return r ? { alt:r.alt, az:r.az, H:r.H } : { alt:-90, az:0, H:0 };
  }
  const Ttt = (jd + deltaT()/86400 - 2451545.0)/36525;
  const eps = obliquity(Ttt), lst = rev(gmst(jd) + lon);
  let eq;
  if(key === 'sun'){
    eq = eclToEq(sunEcl(Ttt).lon, 0, eps);
  } else if(key === 'moon'){
    const m = moonEcl(Ttt), g = eclToEq(m.lon, m.lat, eps);
    eq = moonTopo(g.ra, g.dec, m.distKm, lst, lat, elev);
  } else {
    const p = planetEcl(key, Ttt);
    eq = eclToEq(p.lon, p.lat, eps);
  }
  const aa = altaz(eq.ra, eq.dec, lst, lat);
  return { alt: aa.alt, az: aa.az, H: aa.H };
}
/* jdStart から1日分。戻り値は JD（UT） */
function riseSet(key, jdStart, lat, lon, elev){
  const h0 = h0For(key), N = 144, step = 1/N;
  const f = jd => bodyAt(key, jd, lat, lon, elev);
  const refine = (a, b, g) => { // g(jd) の符号変化を二分法で詰める
    let fa = g(a);
    for(let i=0;i<20;i++){
      const m=(a+b)/2, fm=g(m);
      if((fa<0) === (fm<0)){ a=m; fa=fm; } else { b=m; }
    }
    return (a+b)/2;
  };
  const gAlt = jd => f(jd).alt - h0;
  const gH   = jd => { const h=f(jd).H; return h>180 ? h-360 : h; };
  let rise=null, set=null, transit=null, prev=null;
  for(let i=0;i<=N;i++){
    const jd = jdStart + i*step, c = f(jd);
    if(prev){
      const pa = prev.alt - h0, ca = c.alt - h0;
      if(pa < 0 && ca >= 0 && rise===null) rise = refine(prev.jd, jd, gAlt);
      if(pa >= 0 && ca < 0 && set===null)  set  = refine(prev.jd, jd, gAlt);
      const ph = prev.H>180?prev.H-360:prev.H, ch = c.H>180?c.H-360:c.H;
      if(ph < 0 && ch >= 0 && transit===null) transit = refine(prev.jd, jd, gH);
    }
    prev = { jd, alt:c.alt, H:c.H };
  }
  const maxAlt = transit!==null ? f(transit).alt : null;
  return { rise, set, transit, maxAlt };
}
if(typeof module !== "undefined") module.exports = {computeAll, riseSet, bodyAt, eclipticFrame, starAt, STARS, jdFromDate, dateFromJD, BODIES, gmst, moonEcl, sunEcl, planetEcl, obliquity, eclToEq, helio};

/* --- 黄道と地平線・子午線の交点（地心黄経、度） --- */
function eclipticFrame(jd, lat, lon){
  const Ttt = (jd + deltaT()/86400 - 2451545.0)/36525;
  const eps = obliquity(Ttt), lst = rev(gmst(jd) + lon);
  const altOf = lam => { const q = eclToEq(lam, 0, eps); return altaz(q.ra, q.dec, lst, lat); };
  // 子午線上の点（上方正中＝北半球では南の方向）
  const mc = rev(Math.atan2(sind(lst)/cosd(eps), cosd(lst))*R2D);
  // 地平線との交点（高度0）を2つ求める
  const hits = [];
  let prev = altOf(0).alt;
  for(let i=1;i<=360;i++){
    const a = altOf(i).alt;
    if((prev < 0) !== (a < 0)){
      let lo=i-1, hi=i, flo=prev;
      for(let k=0;k<24;k++){ const m=(lo+hi)/2, fm=altOf(m).alt; if((flo<0)===(fm<0)){lo=m; flo=fm;} else hi=m; }
      const lam = (lo+hi)/2;
      hits.push({ lam: rev(lam), az: altOf(lam).az });
    }
    prev = a;
  }
  const east = hits.find(h => h.az < 180), west = hits.find(h => h.az >= 180);
  return {
    mc, mcAz: altOf(mc).az, mcAlt: altOf(mc).alt,
    asc: east ? east.lam : null,
    desc: west ? west.lam : null
  };
}

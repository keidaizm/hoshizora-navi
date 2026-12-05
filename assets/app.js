/* ===== アプリ本体 ===== */
const DIR16 = ['北','北北東','北東','東北東','東','東南東','南東','南南東','南','南南西','南西','西南西','西','西北西','北西','北北西'];
const dirName = az => DIR16[Math.round(rev(az)/22.5) % 16];
const PRESETS = [
  ['松戸市',35.7876,139.9030,10],['東京(新宿)',35.6895,139.6917,40],['横浜',35.4437,139.6380,10],
  ['名古屋',35.1815,136.9066,15],['大阪',34.6937,135.5023,10],['京都',35.0116,135.7681,50],
  ['札幌',43.0618,141.3545,20],['仙台',38.2682,140.8694,40],['福岡',33.5904,130.4017,10],
  ['那覇',26.2124,127.6809,30]
];
let LOC = { name:'松戸市', lat:35.7876, lon:139.9030, elev:10 };
try{ const s=localStorage.getItem('astro_loc'); if(s) LOC=JSON.parse(s); }catch(e){}
const saveLoc = ()=>{ try{ localStorage.setItem('astro_loc', JSON.stringify(LOC)); }catch(e){} };

let BASE = Date.now(), OFFSET = 0, LIVE = true;
const curDate = ()=> new Date(BASE + OFFSET*60000);

/* --- 書式 --- */
const pad = n => String(n).padStart(2,'0');
const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const hmJD = jd => jd===null||jd===undefined ? '—' : hm(dateFromJD(jd));
const hmJDday = (jd, ref) => {
  if(jd===null||jd===undefined) return '—';
  const d = dateFromJD(jd);
  const same = d.toDateString() === ref.toDateString();
  const next = new Date(ref.getTime()+86400000).toDateString() === d.toDateString();
  return (same ? '' : next ? '翌' : `${d.getMonth()+1}/${d.getDate()} `) + hm(d);
};
const fmtDeg = v => `${v>=0?'':'−'}${Math.abs(v).toFixed(1)}°`;
const fmtDist = (km) => km >= 1e7 ? `${(km/AU_KM).toFixed(3)} au（${(km/1e8).toFixed(2)}億km）` : `${Math.round(km).toLocaleString('ja-JP')} km`;

/* --- 月相 --- */
function moonPhaseName(frac, illum){
  const f = frac*29.53;
  if(frac < 0.02 || frac > 0.98) return '新月';
  if(Math.abs(frac-0.25) < 0.018) return '上弦の月';
  if(Math.abs(frac-0.5) < 0.018) return '満月';
  if(Math.abs(frac-0.75) < 0.018) return '下弦の月';
  if(frac < 0.25) return f < 4.5 ? '三日月（細い月）' : '上弦前の月';
  if(frac < 0.5)  return f < 13 ? '十三夜に向かう月' : '満月前の月';
  if(frac < 0.75) return '満月後の欠けゆく月';
  return '明け方の細い月';
}
/* 次の朔望（指定位相へ達する時刻を探索） */
function nextPhase(jdFrom, targetFrac){
  const g = jd => {
    const T=(jd+deltaT()/86400-2451545)/36525;
    let d = rev(moonEcl(T).lon - sunEcl(T).lon)/360 - targetFrac;
    if(d > 0.5) d -= 1; if(d < -0.5) d += 1;
    return d;
  };
  let a = jdFrom, fa = g(a);
  for(let i=1;i<=240;i++){
    const b = jdFrom + i*0.25, fb = g(b);
    if(fa < 0 && fb >= 0){
      let lo=a, hi=b, flo=fa;
      for(let k=0;k<30;k++){ const m=(lo+hi)/2, fm=g(m); if((flo<0)===(fm<0)){lo=m;flo=fm;} else hi=m; }
      return (lo+hi)/2;
    }
    a=b; fa=fb;
  }
  return null;
}
/* --- 月の輝面の向き（画面座標） --- */
function limbScreenDir(moon, sun){
  const v = (alt,az)=>[cosd(alt)*sind(az), cosd(alt)*cosd(az), sind(alt)];
  const s = v(sun.alt, sun.az);
  const eAz = [cosd(moon.az), -sind(moon.az), 0];
  const eAlt = [-sind(moon.alt)*sind(moon.az), -sind(moon.alt)*cosd(moon.az), cosd(moon.alt)];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  let x = dot(s,eAz), y = dot(s,eAlt);
  const n = Math.hypot(x,y) || 1;
  return { x:x/n, y:-y/n }; // SVG座標（y下向き）
}
/* 月の形のパス（+x側が明るい、r=半径） */
function moonPath(r, phaseAngle){
  const c = cosd(phaseAngle), pts = [];
  for(let u=0; u<=180; u+=3) pts.push([r*sind(u), -r*cosd(u)]);
  for(let u=180; u>=0; u-=3) pts.push([-r*c*sind(u), -r*cosd(u)]);
  return 'M' + pts.map(p=>`${p[0].toFixed(2)},${p[1].toFixed(2)}`).join('L') + 'Z';
}

/* --- 空の色 --- */
function skyColors(sunAlt){
  const stops = [
    [ 10, ['#4a9fd4','#8fc8e8']], [  0, ['#2e5f8a','#e8a35c']],
    [ -6, ['#1b3b63','#7d4a6b']], [-12, ['#111f3d','#2a2a52']],
    [-18, ['#0a1330','#141a34']], [-90, ['#070d22','#0b1028']]
  ];
  let a = stops[0], b = stops[stops.length-1];
  for(let i=0;i<stops.length-1;i++){
    if(sunAlt <= stops[i][0] && sunAlt >= stops[i+1][0]){ a=stops[i]; b=stops[i+1]; break; }
  }
  if(sunAlt > 10) return stops[0][1];
  const t = (a[0]-sunAlt)/(a[0]-b[0]);
  const mix=(c1,c2)=>{
    const h=s=>[1,3,5].map(i=>parseInt(s.substr(i,2),16));
    const p=h(c1), q=h(c2);
    return '#'+p.map((v,i)=>Math.round(v+(q[i]-v)*t).toString(16).padStart(2,'0')).join('');
  };
  return [mix(a[1][0],b[1][0]), mix(a[1][1],b[1][1])];
}

/* ===== 描画 ===== */
const $ = id => document.getElementById(id);
let ST = null; // 現在の計算結果

function compute(){
  const d = curDate(), jd = jdFromDate(d);
  const r = computeAll(jd, LOC.lat, LOC.lon, LOC.elev);
  // その日の出没（地方時0時から1日）
  const day0 = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0);
  const jd0 = jdFromDate(day0);
  for(const b of BODIES){
    const rs = riseSet(b.k, jd0, LOC.lat, LOC.lon, LOC.elev);
    Object.assign(r.bodies[b.k], {rise:rs.rise, set:rs.set, transit:rs.transit, maxAlt:rs.maxAlt});
  }
  r.date = d; r.day0 = day0;
  ST = r;
  return r;
}

/* --- 空のパノラマ --- */
function renderSky(r){
  const W=740, H=270, L=14, Rr=W-14, T=18, B=H-30;
  const ALT_HI=90, ALT_LO=-12;
  const xOf = az => L + rev(az)/360*(Rr-L);
  const yOf = alt => T + (ALT_HI-Math.max(ALT_LO,Math.min(ALT_HI,alt)))/(ALT_HI-ALT_LO)*(B-T);
  const [c1,c2] = skyColors(r.sunAlt);
  const yH = yOf(0);
  let s = `<svg viewBox="0 0 ${W} ${H}" class="sky">
  <defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
    <clipPath id="skyclip"><rect x="${L}" y="${T}" width="${Rr-L}" height="${B-T}"/></clipPath></defs>
  <rect x="${L}" y="${T}" width="${Rr-L}" height="${yH-T}" fill="url(#sg)"/>
  <rect x="${L}" y="${yH}" width="${Rr-L}" height="${B-yH}" fill="#0a0c14"/>`;
  // 星（夜のみ）
  if(r.sunAlt < -6){
    const op = Math.min(1, (-r.sunAlt-6)/10);
    const rnd = (n)=>{ const v = Math.sin(n*127.1+311.7)*43758.5453; return v - Math.floor(v); };
    let st='';
    for(let i=0;i<120;i++){
      const sx = L + rnd(i)*(Rr-L), sy = T + rnd(i+500)*(yH-T);
      const rr = 0.45 + rnd(i+900)*0.85;
      st += `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${rr.toFixed(2)}" fill="#fff" opacity="${(0.2+0.55*rnd(i+1300))*op}"/>`;
    }
    s += `<g clip-path="url(#skyclip)">${st}</g>`;
  }
  // 高度線
  for(const a of [30,60]) s += `<line x1="${L}" y1="${yOf(a)}" x2="${Rr}" y2="${yOf(a)}" stroke="#ffffff" stroke-opacity=".13" stroke-dasharray="3 5"/><text x="${L+3}" y="${yOf(a)-3}" class="gl">${a}°</text>`;
  s += `<line x1="${L}" y1="${yH}" x2="${Rr}" y2="${yH}" stroke="#7d8aa8" stroke-width="1.4"/>`;
  // 方位目盛
  const majors = [[0,'北'],[45,'北東'],[90,'東'],[135,'南東'],[180,'南'],[225,'南西'],[270,'西'],[315,'北西'],[360,'北']];
  for(const [az,nm] of majors){
    const x = L + az/360*(Rr-L);
    s += `<line x1="${x}" y1="${T}" x2="${x}" y2="${B}" stroke="#ffffff" stroke-opacity=".12"/>`;
    s += `<text x="${x}" y="${B+16}" class="azl" text-anchor="middle">${nm}</text>`;
  }
  // 恒星
  if(SHOW_STARS){
    let sv = '';
    for(const st of STARS){
      const q = starAt(st[0], r.jd, LOC.lat, LOC.lon);
      if(q.altApp < ALT_LO) continue;
      const x = xOf(q.az), y = yOf(q.altApp), up = q.altApp > 0;
      const rad = Math.max(1.3, 3.1 - q.mag*0.72);
      const sc = r.sunAlt > -6 ? '#2f4474' : '#ffffff';
      sv += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rad.toFixed(1)}" fill="${sc}" opacity="${up?0.95:0.25}"/>`;
      if(q.mag < 1.0 || st[0] === 'polaris')
        sv += `<text x="${x.toFixed(1)}" y="${(y - rad - 4).toFixed(1)}" class="sl" text-anchor="middle" opacity="${up?0.85:0.3}">${q.ja}</text>`;
    }
    s += sv;
  }
  // 天体
  const order = BODIES.map(b=>r.bodies[b.k]).sort((a,b)=>a.alt-b.alt);
  const placed = [];
  for(const b of order){
    if(b.alt < ALT_LO) continue;
    const x = xOf(b.az), y = yOf(b.alt);
    const up = b.altApp > 0;
    const op = up ? 1 : 0.33;
    let rad = 4;
    if(b.key==='sun') rad = 10; else if(b.key==='moon') rad = 9;
    else rad = Math.max(2.6, Math.min(6.4, 4.6 - b.mag*0.62));
    if(b.key==='sun'){
      s += `<circle cx="${x}" cy="${y}" r="${rad+7}" fill="#ffd24a" opacity="${0.22*op}"/>`;
      s += `<circle cx="${x}" cy="${y}" r="${rad}" fill="#ffd24a" opacity="${op}"/>`;
    } else if(b.key==='moon'){
      const d = limbScreenDir(b, r.bodies.sun);
      const ang = Math.atan2(d.y, d.x)*R2D;
      s += `<circle cx="${x}" cy="${y}" r="${rad}" fill="#2a2f44" opacity="${op}"/>`;
      s += `<g transform="translate(${x},${y}) rotate(${ang.toFixed(1)})" opacity="${op}"><path d="${moonPath(rad, b.phaseAngle)}" fill="#f2efe6"/></g>`;
    } else {
      s += `<circle cx="${x}" cy="${y}" r="${rad+3}" fill="${b.col}" opacity="${0.18*op}"/>`;
      s += `<circle cx="${x}" cy="${y}" r="${rad}" fill="${b.col}" opacity="${op}"/>`;
    }
    let ty = y < T+22 ? y+17 : y-rad-6;
    for(let guard=0; guard<6; guard++){
      if(!placed.some(q=>Math.abs(q.x-x)<34 && Math.abs(q.y-ty)<12)) break;
      ty += 14;
    }
    placed.push({x, y:ty});
    s += `<text x="${x}" y="${ty}" class="bl" text-anchor="middle" opacity="${up?1:0.45}">${b.ja}</text>`;
  }
  s += `</svg>`;
  $('sky').innerHTML = s;
  $('skyNote').textContent = r.sunAlt > -0.8 ? '昼間なので肉眼では見えません（位置のみ表示）'
    : r.sunAlt > -12 ? '薄明中。明るい星から見えはじめます'
    : '地平線より下の天体は暗く表示しています';
}

/* --- 月カード --- */
function renderMoon(r){
  const m = r.bodies.moon, s = r.bodies.sun;
  const age = m.phaseFrac*29.5306;
  const d = limbScreenDir(m, s);
  const ang = Math.atan2(d.y, d.x)*R2D;
  const R = 56;
  $('moonArt').innerHTML = `<svg viewBox="-80 -80 160 160">
    <circle r="${R}" fill="#1c2136" stroke="#39405c"/>
    <g transform="rotate(${ang.toFixed(1)})">
      <path d="${moonPath(R, m.phaseAngle)}" fill="url(#mg)"/>
    </g>
    <defs><radialGradient id="mg" cx="35%" cy="30%" r="80%">
      <stop offset="0" stop-color="#fffdf6"/><stop offset="1" stop-color="#ddd8c8"/></radialGradient></defs>
    </svg>`;
  $('moonName').textContent = moonPhaseName(m.phaseFrac, m.illum);
  $('moonSub').innerHTML = `月齢 <b>${age.toFixed(1)}</b> 日 ／ 輝面比 <b>${(m.illum*100).toFixed(0)}%</b> ／ ${m.waxing?'満ちていく':'欠けていく'}`;
  const up = m.altApp > 0;
  $('moonNow').innerHTML = up
    ? `いま <b>${dirName(m.az)}</b>の空、高度 <b>${m.altApp.toFixed(0)}°</b>`
    : `いまは地平線の下（${dirName(m.az)}、高度 ${m.altApp.toFixed(0)}°）`;
  $('moonRS').innerHTML = `
    <div><span>月の出</span><b>${hmJDday(m.rise, r.date)}</b></div>
    <div><span>南中</span><b>${hmJDday(m.transit, r.date)}</b>${m.maxAlt?` <i>${m.maxAlt.toFixed(0)}°</i>`:''}</div>
    <div><span>月の入り</span><b>${hmJDday(m.set, r.date)}</b></div>
    <div><span>地心距離</span><b>${Math.round(m.geoKm).toLocaleString('ja-JP')} km</b></div>`;
  const jd = r.jd;
  const nx = [['新月',0],['上弦',0.25],['満月',0.5],['下弦',0.75]]
    .map(([n,f])=>({n, jd:nextPhase(jd,f)}))
    .filter(x=>x.jd).sort((a,b)=>a.jd-b.jd);
  $('moonNext').innerHTML = nx.map(x=>{
    const dd = dateFromJD(x.jd);
    return `<div><span>次の${x.n}</span><b>${dd.getMonth()+1}/${dd.getDate()} ${hm(dd)}</b></div>`;
  }).join('');
  $('moonTilt').textContent = `※ 月の絵は、いまの空での傾き（輝いている側の向き）を再現しています`;
}

/* --- 天体リスト --- */
function renderList(r){
  let h = `<table class="tbl"><thead><tr><th>天体</th><th>方角</th><th>高度</th><th>明るさ</th><th>出/南中/入り</th></tr></thead><tbody>`;
  for(const b of BODIES){
    const x = r.bodies[b.k];
    const up = x.altApp > 0;
    const faint = x.mag !== null && x.mag > 5.5;
    const vis = !up ? 'down'
      : (r.sunAlt < -6 || b.k==='sun' || b.k==='moon' || (x.mag!==null && x.mag < -2)) ? (faint ? 'faint' : 'ok') : 'day';
    const badge = vis==='ok' ? '<i class="ok">見える</i>' : vis==='day' ? '<i class="day">空が明るい</i>'
      : vis==='faint' ? '<i class="down">肉眼では無理</i>' : '<i class="down">地平線下</i>';
    h += `<tr class="${up?'':'dim'}">
      <td><span class="dot" style="background:${b.col}"></span>${b.ja}<br>${badge}</td>
      <td><b>${dirName(x.az)}</b><br><small>${x.az.toFixed(0)}°</small></td>
      <td><b>${x.altApp.toFixed(0)}°</b></td>
      <td>${x.mag===null?'—':x.mag.toFixed(1)+'等'}</td>
      <td class="rs">${hmJDday(x.rise,r.date)} / ${hmJDday(x.transit,r.date)} / ${hmJDday(x.set,r.date)}</td>
    </tr>`;
  }
  h += `</tbody></table>`;
  $('list').innerHTML = h;
}

/* --- 今夜の見どころ --- */
function renderTonight(r){
  const d = r.date;
  const day0 = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0,0,0);
  const sun = riseSet('sun', jdFromDate(day0), LOC.lat, LOC.lon, LOC.elev);
  const sunset = sun.set, sunriseNext = riseSet('sun', jdFromDate(new Date(day0.getTime()+86400000)), LOC.lat, LOC.lon, LOC.elev).rise;
  if(sunset===null || sunriseNext===null){ $('tonight').innerHTML='<p class="muted">この緯度では計算できません</p>'; return; }
  const step = 10/1440;
  let darkStart = null;
  for(let jd=sunset; jd<=sunriseNext+1e-9; jd+=step){
    if(bodyAt('sun', jd, LOC.lat, LOC.lon, LOC.elev).alt <= -8){ darkStart = jd; break; }
  }
  if(darkStart === null) darkStart = sunset;
  const items = [];
  for(const b of BODIES){
    if(b.k==='sun') continue;
    let best=null, first=null, last=null;
    for(let jd=sunset; jd<=sunriseNext+1e-9; jd+=step){
      const s = bodyAt('sun', jd, LOC.lat, LOC.lon, LOC.elev);
      if(s.alt > -8) continue;
      const x = bodyAt(b.k, jd, LOC.lat, LOC.lon, LOC.elev);
      if(x.alt > 7){
        if(first===null) first=jd;
        last=jd;
        if(!best || x.alt>best.alt) best={jd, alt:x.alt, az:x.az};
      }
    }
    if(best) items.push({b, best, first, last});
  }
  const nakedEye = k => !(k==='uranus' || k==='neptune');
  items.sort((a,b)=> (nakedEye(b.b.k)-nakedEye(a.b.k)) || (a.best.jd-b.best.jd));
  let h = `<div class="tl"><div><span>日の入り</span><b>${hmJD(sunset)}</b></div>
    <div><span>空が暗くなる</span><b>${hmJD(nautical(sunset,1))}</b></div>
    <div><span>明るくなり始め</span><b>${hmJD(nautical(sunriseNext,-1))}</b></div>
    <div><span>日の出</span><b>${hmJD(sunriseNext)}</b></div></div>`;
  if(!items.length){
    h += `<p class="muted">今夜は、月や惑星が高く見える時間帯がありません。</p>`;
  } else {
    h += `<ul class="see">` + items.map(it=>{
      const x=it.b, bb=it.best;
      const fa = bodyAt(x.k, it.first, LOC.lat, LOC.lon, LOC.elev);
      const mg = ST && ST.bodies[x.k].mag;
      const tag = !nakedEye(x.k) ? '<i class="down">双眼鏡・望遠鏡向き</i>'
        : (mg!==null && mg!==undefined ? `<i class="ok">${mg.toFixed(1)}等</i>` : '');
      const extra = x.k==='moon' ? `<i class="day">${moonPhaseName(ST.bodies.moon.phaseFrac)}</i>` : '';
      const start = (it.first - darkStart) < 15/1440
        ? `暗くなった時点で <b>${dirName(fa.az)}</b>の空・高度 ${fa.alt.toFixed(0)}°`
        : `<b>${hmJD(it.first)}</b>ごろ <b>${dirName(fa.az)}</b>の空に見えはじめ`;
      return `<li><b style="color:${x.col}">${x.ja}</b> ${tag}${extra}
        <div>${start}、<b>${hmJD(bb.jd)}</b>ごろ <b>${dirName(bb.az)}</b>の空・高度 <b>${bb.alt.toFixed(0)}°</b>で最も高く</div>
        <div class="dim2">見える時間帯 ${hmJD(it.first)}〜${hmJD(it.last)}</div></li>`;
    }).join('') + `</ul>`;
  }
  $('tonight').innerHTML = h;
}
/* 航海薄明（太陽高度 -12°）の時刻を日没/日出から探す */
function nautical(jdRef, dir){
  let prev = bodyAt('sun', jdRef, LOC.lat, LOC.lon, LOC.elev).alt;
  for(let i=1;i<=240;i++){
    const jd = jdRef + dir*i*(1/1440);
    const a = bodyAt('sun', jd, LOC.lat, LOC.lon, LOC.elev).alt;
    if((prev > -12 && a <= -12) || (prev < -12 && a >= -12)) return jd;
    prev = a;
  }
  return null;
}

/* --- 太陽系俯瞰図 --- */
let SOLAR_ZOOM = 'all';
function renderSolar(r){
  const T = (r.jd + deltaT()/86400 - 2451545)/36525;
  const names = ['mercury','venus','earth','mars','jupiter','saturn','uranus','neptune'];
  const ja = {mercury:'水星',venus:'金星',earth:'地球',mars:'火星',jupiter:'木星',saturn:'土星',uranus:'天王星',neptune:'海王星'};
  const col = {mercury:'#b7a9a0',venus:'#f6e7b4',earth:'#5fa8e8',mars:'#e2704a',jupiter:'#e8c38a',saturn:'#e9d9a8',uranus:'#9fd8e0',neptune:'#7b9ae0'};
  const inner = ['mercury','venus','earth','mars'];
  const use = SOLAR_ZOOM==='inner' ? inner : names;
  const amax = SOLAR_ZOOM==='inner' ? 1.53 : 30.07;
  const Rmax = SOLAR_ZOOM==='inner' ? 112 : 118, p = SOLAR_ZOOM==='inner' ? 0.8 : 0.3;
  const scale = a => Rmax*Math.pow(a/amax, p);
  let s = `<svg viewBox="-178 -152 356 304">`;
  s += `<circle r="7" fill="#ffd24a"/><circle r="14" fill="#ffd24a" opacity=".2"/>`;
  const pos = {};
  for(const n of use){
    const h = helio(n, T);
    const lonH = Math.atan2(h.y,h.x);
    const rr = scale(PL[n][0]);
    pos[n] = { x: rr*Math.cos(lonH), y: -rr*Math.sin(lonH), rr, lonH:rev(lonH*R2D) };
    s += `<circle r="${rr.toFixed(1)}" fill="none" stroke="#8894b5" stroke-opacity=".3"/>`;
  }
  // 地球から見た方向線
  if(pos.earth){
    for(const n of use){
      if(n==='earth') continue;
      s += `<line x1="${pos.earth.x.toFixed(1)}" y1="${pos.earth.y.toFixed(1)}" x2="${pos[n].x.toFixed(1)}" y2="${pos[n].y.toFixed(1)}" stroke="${col[n]}" stroke-opacity=".22" stroke-width=".8"/>`;
    }
  }
  // いまの空の向き（地球から見た地平線・子午線）
  const fixedLabels = [];
  if(pos.earth){
    const fr = eclipticFrame(r.jd, LOC.lat, LOC.lon);
    const E = pos.earth;
    const dirOf = lam => ({ x: cosd(lam), y: -sind(lam) });
    const BX = 176, BY = 150;
    const rayT = (dx, dy) => {
      let t = Infinity;
      if(dx > 1e-9) t = Math.min(t, (BX-E.x)/dx); else if(dx < -1e-9) t = Math.min(t, (-BX-E.x)/dx);
      if(dy > 1e-9) t = Math.min(t, (BY-E.y)/dy); else if(dy < -1e-9) t = Math.min(t, (-BY-E.y)/dy);
      return isFinite(t) ? t : 0;
    };
    if(fr.asc !== null && fr.desc !== null){
      // 地平線より上になる側（東→南→西）を淡く塗る
      const step = (rev(fr.mc - fr.asc) < 180) ? 1 : -1;
      let pts = `${E.x.toFixed(1)},${E.y.toFixed(1)}`;
      for(let k=0; k<=180; k++){
        const d = dirOf(rev(fr.asc + step*k));
        const t = rayT(d.x, d.y) ;
        pts += ` ${(E.x+d.x*t).toFixed(1)},${(E.y+d.y*t).toFixed(1)}`;
      }
      s += `<polygon points="${pts}" fill="#9fd0ff" opacity=".07"/>`;
      // 東西の地平線方向
      for(const [lam, nm] of [[fr.asc,'東の地平線'], [fr.desc,'西の地平線']]){
        const d = dirOf(lam), t = rayT(d.x, d.y);
        s += `<line x1="${E.x.toFixed(1)}" y1="${E.y.toFixed(1)}" x2="${(E.x+d.x*t).toFixed(1)}" y2="${(E.y+d.y*t).toFixed(1)}" stroke="#9fd0ff" stroke-opacity=".45" stroke-width=".9" stroke-dasharray="2 4"/>`;
        const lx = E.x+d.x*t*0.82, ly = E.y+d.y*t*0.82;
        s += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" class="fr" text-anchor="middle" fill="#9fd0ff">${nm}</text>`;
        fixedLabels.push({ x:lx, y:ly, hw:nm.length*4.6 });
      }
    }
    // 南（子午線）の方向
    const dm = dirOf(fr.mc), tm = rayT(dm.x, dm.y);
    s += `<line x1="${E.x.toFixed(1)}" y1="${E.y.toFixed(1)}" x2="${(E.x+dm.x*tm).toFixed(1)}" y2="${(E.y+dm.y*tm).toFixed(1)}" stroke="#ff9a9a" stroke-opacity=".8" stroke-width="1.3" stroke-dasharray="5 4"/>`;
    s += `<text x="${(E.x+dm.x*tm*0.88).toFixed(1)}" y="${(E.y+dm.y*tm*0.88).toFixed(1)}" class="fr" text-anchor="middle" fill="#ff9a9a">南（真南）</text>`;
    fixedLabels.push({ x:E.x+dm.x*tm*0.88, y:E.y+dm.y*tm*0.88, hw:18 });
  }

  // 惑星の点
  const dots = use.map(n=>({x:pos[n].x, y:pos[n].y, n}));
  use.forEach(n=>{
    const q = pos[n], big = n==='earth';
    const rad = n==='jupiter'||n==='saturn' ? 5.2 : big ? 4.6 : 4;
    s += `<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="${rad+3}" fill="${col[n]}" opacity=".2"/>`;
    s += `<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="${rad}" fill="${col[n]}" stroke="${big?'#fff':'none'}" stroke-width="${big?1.2:0}"/>`;
  });
  // ラベル：必ず外向きに置き、点や他のラベルと重なる場合は接線方向にずらす。引き出し線つき
  const labels = [];
  for(const n of use){
    const q = pos[n];
    const d = Math.hypot(q.x,q.y) || 1;
    const ux = q.x/d, uy = q.y/d, px = -uy, py = ux;
    const hw = ja[n].length*5.4 + 2;
    let best = null;
    outer:
    for(const ro of [15, 24, 33, 44, 56]){
      for(const t of [0, 13, -13, 26, -26, 39, -39]){
        const c = { x:q.x + ux*ro + px*t, y:q.y + uy*ro + py*t };
        if(Math.abs(c.x) + hw > 173 || Math.abs(c.y) > 143) continue;
        // 自分の点が明確に最も近いこと
        const dOwn = Math.hypot(q.x-c.x, q.y-c.y);
        if(dots.some(o => o.n !== n && Math.hypot(o.x-c.x, o.y-c.y) < dOwn + 8)) continue;
        if(dots.some(o => o.n !== n && Math.abs(o.x-c.x) < hw+7 && Math.abs(o.y-c.y) < 10)) continue;
        if(labels.some(l => Math.abs(l.x-c.x) < l.hw+hw && Math.abs(l.y-c.y) < 12)) continue;
        if(fixedLabels.some(l => Math.abs(l.x-c.x) < l.hw+hw && Math.abs(l.y-c.y) < 12)) continue;
        best = c; break outer;
      }
    }
    if(!best) best = { x:q.x + ux*15, y:q.y + uy*15 };
    labels.push({ x:best.x, y:best.y, hw, n });
  }
  for(const l of labels){
    const q = pos[l.n];
    const dist = Math.hypot(l.x-q.x, l.y-q.y);
    if(dist > 13){ // 引き出し線
      const t0 = 7/dist, t1 = Math.max(0, (dist-l.hw-5)/dist);
      s += `<line x1="${(q.x+(l.x-q.x)*t0).toFixed(1)}" y1="${(q.y+(l.y-q.y)*t0).toFixed(1)}" x2="${(q.x+(l.x-q.x)*t1).toFixed(1)}" y2="${(q.y+(l.y-q.y)*t1).toFixed(1)}" stroke="${col[l.n]}" stroke-opacity=".55" stroke-width=".9"/>`;
    }
    s += `<text x="${l.x.toFixed(1)}" y="${(l.y+3.6).toFixed(1)}" class="pl" text-anchor="middle" fill="${col[l.n]}">${ja[l.n]}</text>`;
  }
  s += `</svg>`;
  $('solar').innerHTML = s;
  // 日心黄経表
  let t = '<div class="hl">';
  for(const n of names){
    const h = helio(n, T);
    t += `<div><span style="color:${col[n]}">${ja[n]}</span><b>黄経 ${rev(Math.atan2(h.y,h.x)*R2D).toFixed(0)}°</b><small>${Math.hypot(h.x,h.y,h.z).toFixed(2)} au</small></div>`;
  }
  $('helioList').innerHTML = t + '</div>';
}

/* --- ヘッダ --- */
function renderHead(r){
  const d = r.date;
  const wd = ['日','月','火','水','木','金','土'][d.getDay()];
  $('dt').textContent = `${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日(${wd}) ${hm(d)}`;
  $('locName').textContent = `${LOC.name}（${LOC.lat.toFixed(3)}°, ${LOC.lon.toFixed(3)}°）`;
  $('liveBadge').className = (LIVE && OFFSET===0) ? 'badge live' : 'badge off';
  $('liveBadge').textContent = (LIVE && OFFSET===0) ? '現在時刻' : '時刻を変更中';
  $('offLabel').textContent = OFFSET===0 ? 'ちょうど今' :
    `${OFFSET>0?'＋':'−'}${Math.floor(Math.abs(OFFSET)/60)}時間${pad(Math.abs(OFFSET)%60)}分`;
  const sa = r.sunAlt;
  $('skyState').textContent = sa > 0 ? '昼' : sa > -6 ? '市民薄明（薄明るい）' : sa > -12 ? '航海薄明' : sa > -18 ? '天文薄明' : '夜（暗い）';
}

function renderAll(){
  const r = compute();
  renderHead(r);
  if(KIDS){
    renderKids(r);
  } else {
    renderTonight(r); renderMoon(r); renderSky(r); renderList(r); renderStarList(r); renderSolar(r);
  }
  if(typeof renderGuideChips === 'function') renderGuideChips();
}

/* ===== 操作 ===== */
function setLive(on){ LIVE = on; }
function refresh(){ renderAll(); }

$('slider').addEventListener('input', e=>{ OFFSET = +e.target.value; refresh(); });
$('back').addEventListener('click', ()=>{ OFFSET = Math.max(-720, OFFSET-60); $('slider').value=OFFSET; refresh(); });
$('fwd').addEventListener('click', ()=>{ OFFSET = Math.min(720, OFFSET+60); $('slider').value=OFFSET; refresh(); });
$('nowBtn').addEventListener('click', ()=>{ BASE=Date.now(); OFFSET=0; LIVE=true; $('slider').value=0; $('pickWrap').style.display='none'; refresh(); });
function jumpTo(h, m){
  const n = new Date();
  const t = new Date(n.getFullYear(), n.getMonth(), n.getDate(), h, m, 0);
  if(h < 10 && t.getTime() < n.getTime()) t.setDate(t.getDate()+1);
  BASE = t.getTime(); OFFSET = 0; LIVE = false; $('slider').value=0; refresh();
}
$('tonightBtn').addEventListener('click', ()=>jumpTo(20,0));
$('dawnBtn').addEventListener('click', ()=>jumpTo(5,0));
$('pickBtn').addEventListener('click', ()=>{
  const w = $('pickWrap');
  w.style.display = w.style.display==='none' ? 'block' : 'none';
  if(w.style.display==='block'){
    const d = curDate();
    $('pick').value = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
});
$('pick').addEventListener('change', e=>{
  if(!e.target.value) return;
  BASE = new Date(e.target.value).getTime(); OFFSET=0; LIVE=false; $('slider').value=0; refresh();
});
$('zAll').addEventListener('click', ()=>{ SOLAR_ZOOM='all'; $('zAll').className='on'; $('zIn').className=''; renderSolar(ST); });
$('zIn').addEventListener('click', ()=>{ SOLAR_ZOOM='inner'; $('zIn').className='on'; $('zAll').className=''; renderSolar(ST); });

/* 観測地 */
const sel = $('preset');
PRESETS.forEach((p,i)=>{ const o=document.createElement('option'); o.value=i; o.textContent=p[0]; sel.appendChild(o); });
const o2 = document.createElement('option'); o2.value='-1'; o2.textContent='（手動入力）'; sel.appendChild(o2);
function syncLocInputs(){
  $('ilat').value = LOC.lat.toFixed(4); $('ilon').value = LOC.lon.toFixed(4);
  const i = PRESETS.findIndex(p=>Math.abs(p[1]-LOC.lat)<1e-3 && Math.abs(p[2]-LOC.lon)<1e-3);
  sel.value = i>=0 ? String(i) : '-1';
}
sel.addEventListener('change', e=>{
  const i = +e.target.value; if(i<0) return;
  const p = PRESETS[i];
  LOC = {name:p[0], lat:p[1], lon:p[2], elev:p[3]};
  saveLoc(); syncLocInputs(); refresh();
});
$('apply').addEventListener('click', ()=>{
  const la = parseFloat($('ilat').value), lo = parseFloat($('ilon').value);
  if(isNaN(la)||isNaN(lo)||Math.abs(la)>90||Math.abs(lo)>180){ $('geoMsg').textContent='緯度経度を正しく入力してください'; return; }
  LOC = {name:'指定した地点', lat:la, lon:lo, elev:0};
  saveLoc(); syncLocInputs(); $('geoMsg').textContent=''; refresh();
});
$('geo').addEventListener('click', ()=>{
  if(!navigator.geolocation){ $('geoMsg').textContent='この端末では現在地を取得できません'; return; }
  $('geoMsg').textContent='取得中…';
  navigator.geolocation.getCurrentPosition(p=>{
    LOC = {name:'現在地', lat:p.coords.latitude, lon:p.coords.longitude, elev:p.coords.altitude||0};
    saveLoc(); syncLocInputs(); $('geoMsg').textContent='現在地にしました'; refresh();
  }, err=>{
    $('geoMsg').textContent = '取得できませんでした（位置情報の許可を確認してください）';
  }, {enableHighAccuracy:false, timeout:10000, maximumAge:600000});
});

syncLocInputs();


/* ===== 恒星・こどもモード 共通 ===== */
let KIDS = false, SHOW_STARS = true;
try{ KIDS = localStorage.getItem('astro_kids') === '1'; }catch(e){}
const KIDS_NAME = {sun:'たいよう', moon:'つき', mercury:'すいせい', venus:'きんせい', mars:'かせい',
  jupiter:'もくせい', saturn:'どせい', uranus:'てんのうせい', neptune:'かいおうせい'};
const DIR8 = ['きた','きたひがし','ひがし','みなみひがし','みなみ','みなみにし','にし','きたにし'];
const dirKids = az => DIR8[Math.round(rev(az)/45) % 8];
const highWord = alt => alt < 20 ? 'ひくい ところ' : alt < 50 ? 'ななめ うえ' : 'たかい ところ';
function targetInfo(key){
  if(!key) return null;
  if(key.indexOf('star:') === 0){
    const st = STAR_MAP[key.slice(5)];
    return st ? { ja:st[1], kids:st[1], col:starColor(st[5]), sub:st[2], mag:st[5], star:true } : null;
  }
  const b = BODIES.find(x => x.k === key);
  return b ? { ja:b.ja, kids:(KIDS_NAME[b.k] || b.ja), col:b.col, sub:'', star:false } : null;
}
/* いま地平線より上の恒星（高い順） */
function starsUp(jd, minAlt, maxMag, byMag){
  const out = [];
  for(const st of STARS){
    if(maxMag !== undefined && st[5] > maxMag) continue;
    const r = starAt(st[0], jd, LOC.lat, LOC.lon);
    if(r.altApp > (minAlt === undefined ? 0 : minAlt)) out.push(r);
  }
  out.sort(byMag ? (a,b) => a.mag - b.mag : (a,b) => b.altApp - a.altApp);
  return out;
}

/* ===== スマホを向けて探す（方位センサー） ===== */
const GUIDE = { key:null, heading:null, pitch:null, az:null, alt:null,
                sensor:'idle', got:false, timer:null };
const GUIDE_BODIES = BODIES.filter(b => b.k !== 'sun');

function guideTargetNow(){
  if(!GUIDE.key) return;
  const x = bodyAt(GUIDE.key, jdFromDate(new Date()), LOC.lat, LOC.lon, LOC.elev);
  GUIDE.az = x.az; GUIDE.alt = refract(x.alt);
}
function angDiff(a){ a = rev(a); return a > 180 ? a - 360 : a; }

function renderGuideChips(){
  const now = ST ? ST.bodies : null;
  let html = GUIDE_BODIES.map(b=>{
    const up = now && now[b.k].altApp > 0;
    return `<button data-k="${b.k}" class="${GUIDE.key===b.k?'on':''}${up?'':' below'}">
      <span class="pt" style="background:${b.col}"></span>${b.ja}</button>`;
  }).join('');
  const jd = jdFromDate(new Date());
  const su = starsUp(jd, 8, 2.1, true).slice(0, 10);
  if(su.length) html += `<div class="chipsep">いま出ている明るい星（明るい順）</div>` + su.map(st=>
      `<button data-k="star:${st.key}" class="${GUIDE.key==='star:'+st.key?'on':''}">
        <span class="pt" style="background:${st.col}"></span>${st.ja}</button>`).join('');
  $('guideChips').innerHTML = html;
  $('guideChips').querySelectorAll('button').forEach(el=>{
    el.addEventListener('click', ()=>{ selectGuide(el.dataset.k); });
  });
}
function selectGuide(k){
  GUIDE.key = k;
  guideTargetNow();
  renderGuideChips();
  renderGuideStage();
  if(KIDS && ST) renderKids(ST);
  else if(ST) renderStarList(ST);
  if(GUIDE.sensor === 'idle') { /* 開始ボタンを押すまで待つ */ }
  if(!GUIDE.timer) GUIDE.timer = setInterval(()=>{ guideTargetNow(); drawDial(); }, 5000);
}

function renderGuideStage(){
  const st = $('guideStage');
  if(!GUIDE.key){ st.innerHTML = `<p class="gmsg">${KIDS ? 'うえから みたい ものを えらんでね。' : '上から天体を選んでください。'}</p>`; return; }
  const b = targetInfo(GUIDE.key);
  if(!b){ st.innerHTML = ''; return; }
  let ctrl = '';
  if(GUIDE.sensor === 'idle')
    ctrl = `<button class="pri" id="gStart">方位センサーを使う</button>
            <p class="gmsg">端末の向きを読み取って、動かす方向を矢印で示します。<br>（位置情報は使いません）</p>`;
  else if(GUIDE.sensor === 'denied')
    ctrl = `<p class="gmsg">センサーの利用が許可されませんでした。<br>下の方位と高度を手がかりに探してください。</p>`;
  else if(GUIDE.sensor === 'unavailable')
    ctrl = `<p class="gmsg">この画面では方位センサーを使えません。<br>公開URLをブラウザで直接開くか、スマホでお試しください。<br>下の方位と高度を手がかりに探せます。</p>`;
  st.innerHTML = `<div class="gwrap">
      <div class="gtarget">${KIDS
        ? `<b style="color:${b.col}">${b.kids}</b> は <b id="gAz">—</b>　<b id="gAlt">—</b>`
        : `<b style="color:${b.col}">${b.ja}</b>${b.sub?`<small style="color:var(--muted)">（${b.sub}）</small>`:''} は <b id="gAz">—</b> の空、高度 <b id="gAlt">—</b>`}</div>
      <svg id="gdial" viewBox="-112 -112 224 224"></svg>
      <div class="ghint" id="gHint"></div>
      ${ctrl}
    </div>`;
  const sb = $('gStart');
  if(sb) sb.addEventListener('click', startSensors);
  drawDial();
}

async function startSensors(){
  GUIDE.sensor = 'asking';
  try{
    if(typeof DeviceOrientationEvent !== 'undefined' &&
       typeof DeviceOrientationEvent.requestPermission === 'function'){
      const res = await DeviceOrientationEvent.requestPermission();
      if(res !== 'granted'){ GUIDE.sensor = 'denied'; renderGuideStage(); return; }
    }
  }catch(e){ GUIDE.sensor = 'unavailable'; renderGuideStage(); return; }
  GUIDE.sensor = 'on'; GUIDE.got = false;
  window.addEventListener('deviceorientationabsolute', onOrient, true);
  window.addEventListener('deviceorientation', onOrient, true);
  renderGuideStage();
  setTimeout(()=>{
    if(!GUIDE.got && GUIDE.sensor === 'on'){ GUIDE.sensor = 'unavailable'; renderGuideStage(); }
  }, 2600);
}
function onOrient(e){
  let h = null;
  if(typeof e.webkitCompassHeading === 'number' && !isNaN(e.webkitCompassHeading)) h = e.webkitCompassHeading;
  else if(e.absolute && typeof e.alpha === 'number') h = rev(360 - e.alpha);
  if(h === null) return;            // 相対値しか出ない端末は方位を出さない
  GUIDE.got = true;
  GUIDE.heading = h;
  GUIDE.pitch = Math.max(-90, Math.min(90, e.beta || 0));
  drawDial();
}

const DIAL_R = 80, DIAL_TOL = 6;
const DIAL_LBL = [[0,'北','dN'],[90,'東','dE'],[180,'南','dS'],[270,'西','dW']];
const C_TURN = '#ff6b6b', C_TILT = '#ffc266', C_OK = '#6ee7a8';

function buildDial(){
  const el = $('gdial'); if(!el) return false;
  if(el.dataset.built === '1') return true;
  const R = DIAL_R;
  el.setAttribute('viewBox', '-138 -138 276 276');
  let s = `<g id="dTicks">`;
  for(let a=0; a<360; a+=15){
    const big = a % 45 === 0, r1 = big ? R-9 : R-5;
    s += `<line x1="0" y1="${-R}" x2="0" y2="${-r1}" stroke="#55639c" stroke-width="${big?1.3:0.8}" transform="rotate(${a})"/>`;
  }
  s += `</g><circle id="dRing" r="${R}" fill="none" stroke="#39457a" stroke-width="1.4"/>`;
  for(const [a,nm,id] of DIAL_LBL)
    s += `<text id="${id}" class="gc" text-anchor="middle" fill="${a===180?'#ff9a9a':'#c7cfe8'}">${nm}</text>`;
  s += `<g id="dTargetG"><polygon id="dTargetP" points="0,${-R+3} -7,${-R+17} 7,${-R+17}"/>`
     + `<line id="dTargetL" x1="0" y1="${-R+17}" x2="0" y2="-30" stroke-opacity=".5" stroke-width="1.2" stroke-dasharray="3 3"/></g>`;
  s += `<circle id="dAim" r="26" fill="none" stroke="#7f8cc4" stroke-width="1.2"/>`;
  s += `<text id="dAimT" class="gcs" text-anchor="middle" y="4"></text>`;
  s += `<g id="dTurn"></g><g id="dU"></g><g id="dD"></g>`;
  el.innerHTML = s;
  el.dataset.built = '1';
  return true;
}
/* 回す向きを円弧の矢印で示す（弧の長さ＝回す量） */
function turnArc(dAz, color){
  const Ra = DIAL_R + 15, sgn = dAz >= 0 ? 1 : -1;
  const mag = Math.min(Math.abs(dAz), 178);
  const head = Math.min(15, mag * 0.5);
  const P = t => [ (Ra*sind(t)).toFixed(1), (-Ra*cosd(t)).toFixed(1) ];
  const p0 = P(0), p1 = P(sgn*(mag - head)), pe = P(sgn*mag);
  const big = (mag - head) > 180 ? 1 : 0, sweep = sgn > 0 ? 1 : 0;
  let s = '';
  if(mag - head > 1.5)
    s += `<path d="M${p0[0]},${p0[1]} A${Ra},${Ra} 0 ${big} ${sweep} ${p1[0]},${p1[1]}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" opacity=".95"/>`;
  const te = sgn*mag;
  const ang = Math.atan2(sgn*cosd(te), -sgn*sind(te))*R2D;
  s += `<g transform="translate(${pe[0]},${pe[1]}) rotate(${ang.toFixed(1)})"><polygon points="0,-16 -11,9 11,9" fill="${color}"/></g>`;
  return s;
}
/* 傾ける向き（上下）は直線の矢印 */
function chevrons(dir, n, color){
  const R = DIAL_R; let s = '';
  for(let i=0;i<n;i++){
    const d = R + 34 + i*11, w = 9, h = 11;
    const p = dir==='U' ? `M${-h},${-d+w} L0,${-d} L${h},${-d+w}`
                        : `M${-h},${d-w} L0,${d} L${h},${d-w}`;
    s += `<path d="${p}" fill="none" stroke="${color}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" opacity="${(1-i*0.3).toFixed(2)}"/>`;
  }
  return s;
}
function setArrows(id, html){
  const el = document.getElementById(id);
  if(el && el.dataset.k !== html){ el.innerHTML = html; el.dataset.k = html; }
}

let dialPending = false;
function drawDial(){
  if(dialPending) return;
  dialPending = true;
  const run = ()=>{ dialPending = false; updateDial(); };
  if(typeof requestAnimationFrame === 'function') requestAnimationFrame(run); else run();
}

function updateDial(){
  if(!buildDial() || !GUIDE.key) return;
  const b = targetInfo(GUIDE.key); if(!b) return;
  if(GUIDE.az === null || GUIDE.az === undefined) guideTargetNow();
  const R = DIAL_R, q = id => document.getElementById(id);
  const live = GUIDE.heading !== null && GUIDE.heading !== undefined;
  const rot = live ? -GUIDE.heading : 0;
  q('dTicks').setAttribute('transform', `rotate(${rot.toFixed(1)})`);
  for(const [a, nm, id] of DIAL_LBL){
    const ang = a + rot, rr = R - 29, t = q(id);
    t.setAttribute('x', (rr*sind(ang)).toFixed(1));
    t.setAttribute('y', (-rr*cosd(ang) + 4).toFixed(1));
  }
  const ta = GUIDE.az || 0;
  q('dTargetG').setAttribute('transform', `rotate(${(ta + rot).toFixed(1)})`);
  q('dTargetP').setAttribute('fill', b.col);
  q('dTargetL').setAttribute('stroke', b.col);

  let hint = '';
  if(live){
    const dAz = angDiff(ta - GUIDE.heading);
    const dAlt = (GUIDE.alt || 0) - (GUIDE.pitch || 0);
    const azOK = Math.abs(dAz) <= DIAL_TOL, altOK = Math.abs(dAlt) <= DIAL_TOL;
    const nTilt = Math.abs(dAlt) > 35 ? 2 : 1;
    setArrows('dTurn', azOK ? '' : turnArc(dAz, C_TURN));
    setArrows('dU', (altOK || dAlt <= 0) ? '' : chevrons('U', nTilt, C_TILT));
    setArrows('dD', (altOK || dAlt >= 0) ? '' : chevrons('D', nTilt, C_TILT));
    const done = azOK && altOK;
    q('dRing').setAttribute('stroke', done ? C_OK : '#39457a');
    q('dRing').setAttribute('stroke-width', done ? '3' : '1.4');
    q('dAim').setAttribute('stroke', done ? C_OK : '#7f8cc4');
    q('dAim').setAttribute('stroke-dasharray', '');
    q('dAim').setAttribute('stroke-width', done ? '2.6' : '1.2');
    q('dAimT').style.fill = done ? C_OK : '#97a0c4';
    q('dAimT').style.fontSize = done ? '18px' : '';
    q('dAimT').setAttribute('y', done ? '6' : '4');
    q('dAimT').textContent = done ? '●' : '';
    if(KIDS){
      hint = done
        ? `<span class="ok">ここだよ！</span><small>スマホの うえの さきに ${b.kids} が あるよ</small>`
        : `${azOK ? '<span class="ok">むきは OK</span>' : `<span style="color:${C_TURN}">${dAz>0?'みぎ':'ひだり'}へ まわそう</span>`}
           　／　${altOK ? '<span class="ok">たかさは OK</span>' : `<span style="color:${C_TILT}">もっと ${dAlt>0?'うえ':'した'}へ</span>`}
           <small>あかい やじるし＝からだを まわす　きいろ＝スマホを かたむける</small>`;
    } else {
      hint = done
        ? `<span class="ok">この向きです</span><small>スマホの上端の先に ${b.ja} があります</small>`
        : `${azOK ? '<span class="ok">方位OK</span>' : `<span style="color:${C_TURN}">${dAz>0?'右':'左'}へ ${Math.abs(dAz).toFixed(0)}°</span>`}
           　／　${altOK ? '<span class="ok">高さOK</span>' : `<span style="color:${C_TILT}">${dAlt>0?'上':'下'}へ ${Math.abs(dAlt).toFixed(0)}°</span>`}
           <small>赤＝体ごと回す向き　黄＝スマホを傾ける向き</small>`;
    }
  } else {
    for(const id of ['dTurn','dU','dD']) setArrows(id, '');
    q('dRing').setAttribute('stroke', '#39457a');
    q('dRing').setAttribute('stroke-width', '1.4');
    q('dAimT').style.fontSize = ''; q('dAimT').setAttribute('y','4');
    q('dAimT').textContent = '北が上';
    q('dAim').setAttribute('stroke-dasharray', '3 3');
    hint = `<small>方位環は北が上の固定表示です</small>`;
  }
  const hEl = $('gHint'); if(hEl) hEl.innerHTML = hint;
  const azEl = $('gAz'), altEl = $('gAlt');
  const al = GUIDE.alt || 0;
  if(azEl) azEl.textContent = KIDS ? `${dirKids(ta)}の そら` : `${dirName(ta)}（${ta.toFixed(0)}°）`;
  if(altEl) altEl.textContent = KIDS
    ? (al < 0 ? 'いまは みえないよ' : 'たかさ ' + al.toFixed(0) + 'ど')
    : `${al.toFixed(0)}°${al < 0 ? '（地平線の下）' : ''}`;
}


/* ===== 明るい星の一覧 ===== */
let STAR_LIST_ALL = false;
function renderStarList(r){
  const el = $('starList'); if(!el) return;
  const up = starsUp(r.jd, 0).sort((a,b) => a.mag - b.mag);
  if(!up.length){ el.innerHTML = '<p class="muted">いま地平線の上に出ている登録星はありません。</p>'; return; }
  const shown = STAR_LIST_ALL ? up : up.slice(0, 12);
  let h = '';
  if(r.sunAlt > -6) h += `<p class="muted" style="margin:0 0 8px">いまは空が明るいため肉眼では見えません（位置のみ表示）。</p>`;
  h += '<div class="stars">' + shown.map(st=>{
    const d = Math.max(3, 9 - st.mag*2);
    return `<button class="srow${GUIDE.key==='star:'+st.key?' on':''}" data-k="star:${st.key}">
      <span class="sdot" style="width:${d.toFixed(1)}px;height:${d.toFixed(1)}px"></span>
      <span class="snm"><b>${st.ja}</b><small>${st.constellation}${st.note ? ' ・ ' + st.note : ''}</small></span>
      <span class="sdir"><b>${dirName(st.az)} ${st.altApp.toFixed(0)}°</b><small>${st.mag.toFixed(2)}等</small></span>
    </button>`;
  }).join('') + '</div>';
  if(up.length > 12)
    h += `<button class="smore" id="starMore">${STAR_LIST_ALL ? '上位だけ表示' : `すべて表示（${up.length}個）`}</button>`;
  el.innerHTML = h;
  el.querySelectorAll('.srow').forEach(b => b.addEventListener('click', ()=>{
    selectGuide(b.dataset.k);
    const g = $('guideHome'); if(g && g.scrollIntoView) g.scrollIntoView({behavior:'smooth', block:'start'});
  }));
  const mb = $('starMore');
  if(mb) mb.addEventListener('click', ()=>{ STAR_LIST_ALL = !STAR_LIST_ALL; renderStarList(r); });
}

/* ===== こどもモード ===== */
function renderKids(r){
  const list = $('kidsList'); if(!list) return;
  const d = r.date;
  $('kTime').textContent = `${d.getMonth()+1}がつ ${d.getDate()}にち ${d.getHours()}じ ${pad(d.getMinutes())}ふん`;
  const dark = r.sunAlt < -6;
  const items = [];
  const m = r.bodies.moon;
  if(m.altApp > -1) items.push({ k:'moon', name:'つき', alt:m.altApp, az:m.az, moon:m });
  for(const k of ['venus','jupiter','mars','saturn','mercury']){
    const b = r.bodies[k];
    if(b.altApp > 8 && (dark || b.mag < -3.5))
      items.push({ k, name:KIDS_NAME[k], alt:b.altApp, az:b.az, col:b.col });
  }
  if(dark) for(const st of starsUp(r.jd, 12, 1.7, true).slice(0, 6))
    items.push({ k:'star:'+st.key, name:st.ja, alt:st.altApp, az:st.az, col:'#fff', sub:st.constellation });
  items.sort((a, b) => b.alt - a.alt);

  $('kidsNote').textContent =
      r.sunAlt > 0
        ? (items.length ? 'いまは ひるま。つき や とても あかるい ほし なら みえるかも。'
                        : 'いまは ひるまで、みえるものが ないみたい。よるに また みてね。')
    : !dark ? 'そらが まだ すこし あかるいよ。もうすこし まつと ほしが ふえるよ。'
    : (items.length ? 'みたい ものを えらぶと、スマホで さがせるよ。'
                    : 'いまは みえるものが すくないみたい。じかんを おいて また みてみてね。');

  list.innerHTML = items.map(it=>{
    let icon;
    if(it.k === 'moon'){
      const dir = limbScreenDir(m, r.bodies.sun), ang = Math.atan2(dir.y, dir.x)*R2D;
      icon = `<svg viewBox="-24 -24 48 48"><circle r="21" fill="#2a2f44"/>
        <g transform="rotate(${ang.toFixed(1)})"><path d="${moonPath(21, m.phaseAngle)}" fill="#f6f3e8"/></g></svg>`;
    } else {
      icon = `<span class="kdot" style="background:${it.col}"></span>`;
    }
    return `<button class="kitem${GUIDE.key===it.k?' on':''}" data-k="${it.k}">
      <span class="kicon">${icon}</span>
      <span class="ktext"><b>${it.name}</b>
        <small>${dirKids(it.az)}の そら　${highWord(it.alt)}（たかさ ${it.alt.toFixed(0)}ど）${it.sub ? '　' + it.sub : ''}</small></span>
      <span class="kgo">さがす ▸</span></button>`;
  }).join('');
  list.querySelectorAll('.kitem').forEach(b => b.addEventListener('click', ()=>{
    selectGuide(b.dataset.k);
    const g = $('kidsGuide'); if(g && g.scrollIntoView) g.scrollIntoView({behavior:'smooth', block:'start'});
  }));
}

function setKids(on){
  KIDS = on;
  document.body.classList.toggle('kids', on);
  $('kidsView').hidden = !on;
  $('kidsBtn').textContent = on ? 'おとなモード' : 'こどもモード';
  $('appTitle').innerHTML = on ? 'きょう の <span>そら</span>' : 'いまの<span>太陽系</span>と<span>月</span>';
  if(on){ BASE = Date.now(); OFFSET = 0; LIVE = true; const sl = $('slider'); if(sl) sl.value = 0; }
  const panel = $('guidePanel');
  if(panel) (on ? $('kidsGuide') : $('guideHome')).appendChild(panel);
  try{ localStorage.setItem('astro_kids', on ? '1' : '0'); }catch(e){}
  renderAll();
  renderGuideStage();
}

/* 初期表示 */
$('kidsBtn').addEventListener('click', ()=> setKids(!KIDS));
const ss = $('showStars');
if(ss) ss.addEventListener('change', e=>{ SHOW_STARS = e.target.checked; if(ST) renderSky(ST); });
setKids(KIDS);
renderAll();
renderGuideChips();
renderGuideStage();
setInterval(()=>{ if(LIVE && OFFSET===0){ BASE = Date.now(); renderAll(); } }, 30000);

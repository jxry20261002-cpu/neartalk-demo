// Standalone illustrations. Synthetic faces, no external assets.
const paths={
 near:'M5.2 5a10 10 0 1 0 10-2.5 M12 4v3 M20 4l-6 6 M12 9a3 3 0 1 0 .1 0',
 discover:'M12 2a10 10 0 1 1-.01 0 M17 7l-3 7-7 3 3-7z',
 messages:'M21.5 11.5c0 5.5-4.1 9-9.5 9a11 11 0 0 1-4.4-.9L3 21l1.3-4.9A9 9 0 0 1 2.5 11.5C2.5 6.1 6.8 3 12 3s9.5 3.1 9.5 8.5Z M8.5 11.6h.2m3.2 0h.2m3.2 0h.2',
 me:'M12 2.6a4.6 4.6 0 1 1-.01 0 M3.5 21c0-9.8 17-9.8 17 0',
 pin:'M12 21s7-6.1 7-12a7 7 0 1 0-14 0c0 6 7 12 7 12Z M12 6.5a2.5 2.5 0 1 1-.01 0',
 arrow:'M9 5l7 7-7 7',go:'M4 12h16m-7-7 7 7-7 7',
 pause:'M8 6v12M16 6v12',plus:'M4 12h16M12 4v16',target:'M12 4a8 8 0 1 1-.01 0M12 1v5M12 18v5M1 12h5m12 0h5M12 10a2 2 0 1 1-.1 0',
 send:'M21 3L3 10l8 3 3 8 7-18ZM11 13 21 3',heart:'M12 21S2 14.2 2 8.8C2 3.5 8.7 1.4 12 6 15.3 1.4 22 3.5 22 8.8 22 14.2 12 21 12 21Z',
 pluscircle:'M12 2a10 10 0 1 0 .01 0M7 12h10m-5-5v10',search:'M10 2.8a7.3 7.3 0 1 1-.01 0 M16 16l5 5',
 edit:'M13 5l5 5M5 14l-1 6 6-1L21 8a2 2 0 0 0 0-3l-2-2a2 2 0 0 0-3 0Z',
 bell:'M5 9a7 7 0 0 1 14 0c0 5 1 6 2 8H3c1-2 2-3 2-8M9 20q3 3 6 0',
 gear:'M10 2h4l1 2 2 1 2-.2 2 3.5-1.3 2v3.4l1.3 2-2 3.5-2-.2-2 1-1 2h-4l-1-2-2-1-2 .2-2-3.5 1.3-2v-3.4L3 8.3l2-3.5 2 .2 2-1zM12 8.4a3.6 3.6 0 1 0 .01 0',
 clock:'M12 2a10 10 0 1 0 .01 0M12 6v6l4 2',shield:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',
 crown:'M3 6l5 5 4-7 4 7 5-5-2 12H5ZM6 21h12',
 people:'M9 4a4 4 0 1 0 .1 0M2 20c0-8 14-8 14 0m0-16q7 3 0 8m2 3q4 1 4 5',
 close:'M6 6l12 12m0-12L6 18',more:'M5 12h.2m6.7 0h.2m6.7 0h.2',
 pic:'M3 6q0-3 3-3h12q3 0 3 3v12q0 3-3 3H6q-3 0-3-3ZM4 18l6-6 3 3 3-3 5 5M15 7h.1',
 sound:'M4 10v4m4-8v12m4-15v18m4-14v10m4-7v4',
 check:'M4 12l5 5L20 6',star:'M12 1Q12 12 1 12Q12 12 12 23Q12 12 23 12Q12 12 12 1'
}
const icon=(k,s=20)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${k==='more'?3.6:1.85}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`
function logo(bg='#0a9b82',fg='white'){
return `<svg viewBox="0 0 48 48" width="30" height="30" aria-hidden="true"><path d="M23 2C10 2 2 10 2 22c0 5 1 8 4 12L3 46l13-5C33 46 46 36 46 22 46 9 37 2 23 2" fill="${bg}"/><path d="M15 30V17m0 7c2-11 16-12 16-1v7" fill="none" stroke="${fg}" stroke-width="6" stroke-linecap="round"/><circle cx="38" cy="11" r="4" fill="#caff82"/></svg>`}
const names=['阿屿','小满','林川','阿梨','许一','星野','小夏','阿泽','小鱼','言午']
const bios=['收藏落日晚霞，偶尔拍照。','想找人一起去看日落','周末打羽毛球吗？','恰好在听你喜欢的歌','骑行 · 滑板 · 摇滚','周五一起去图书馆','奶茶不加冰，电影看两遍','今天也在练吉他','最近在学胶片摄影','球场见！']
const palette=[
 ['a2eee4','242939','197364'],['ffd095','5f322a','f37756'],['b6d5ff','212434','465e93'],['f5b5c7','352137','fff2ed'],['ffe8aa','24212e','393953'],['c0c2ff','44312f','9971cb'],['d0ecc9','ac522e','558358'],['f9b18c','211e28','283452'],['f0c4e3','292437','be465f'],['90dad9','8a4534','e7ac3b']]
function portrait(i){
 const [bg,h,t]=palette[i].map(s=>'#'+s), f=[1,3,5,6,8].includes(i), skin=['#ffd4af','#ffdbbf','#eab086','#ffdec3'][i%4],hair=[
 'M20 42L15 32 22 20 17 18Q33 16 39 6L40 14Q64 4 74 20L83 20 78 28Q88 35 79 51L70 39 70 48 57 30 58 43 48 36 39 46 40 36 27 45 28 37 21 53Z',
 'M18 46Q9 11 45 12T81 51Q66 44 61 27Q52 41 25 43L23 56Z',
 'M17 50Q7 21 25 18Q33 5 54 12L63 7 65 12 79 11 76 17Q88 26 79 53L74 37 57 33 52 25Q43 39 28 39L22 53Z',
 'M18 49Q11 12 48 11T82 47L73 53 68 37 64 44 54 43 48 31 48 43 29 44 26 36 22 54Z'
 ][i%4]
 return `<svg class="portrait" viewBox="0 0 100 100" aria-hidden="true"><path fill="${bg}" d="M0 0h100v100H0z"/><circle cx="27" cy="25" r="48" fill="#fff" opacity=".18"/><g transform="rotate(${[-5,-10,8,6,-6,7][i%6]} 50 50)">
 ${f?`<path fill="${h}" d="M6 85C24 68-2 8 48 9S76 63 96 84Q62 96 6 85"/>${i===1||i===6?`<circle cx="30" cy="16" r="14" fill="${h}"/><path d="M17 24Q30 13 40 19" stroke="#fff2b7" stroke-width="5" fill="none"/>`:''}`:''}
 <path fill="${t}" d="M4 110Q10 74 41 74H59Q92 75 97 111"/><path fill="#fff" opacity=".74" d="M29 78Q50 69 71 78L59 91 50 84 41 91Z"/>
 <rect x="41" y="61" rx="8" width="18" height="22" fill="${skin}"/><path fill="#c86b56" opacity=".55" d="M41 74q11 10 18 0V64H41Z"/>
 <g fill="${skin}"><circle cx="21" cy="54" r="7"/><circle cx="79" cy="54" r="7"/><rect x="22" y="19" width="56" height="56" rx="25"/></g>
 <path fill="${h}" d="${hair}"/><path fill="none" stroke="#fff" opacity=".13" stroke-linecap="round" stroke-width="4" d="M29 26Q38 18 48 19"/>
 <g fill="#ec8365" opacity=".5"><ellipse cx="32" cy="58" rx="6" ry="3"/><ellipse cx="68" cy="58" rx="6" ry="3"/></g>
 <g fill="#271d28">${[1,7,8].includes(i)?'<path d="M32 52q5-8 10 0m16 0q5-8 10 0" stroke="#312331" fill="none" stroke-width="3" stroke-linecap="round"/>':'<ellipse cx="37" cy="51" rx="2.6" ry="3.8"/><ellipse cx="63" cy="51" rx="2.6" ry="3.8"/>'}</g>
 <path d="M44 61Q50 66 56 61${i%3?'Q51 74 44 61':''}" stroke="#8d433d" fill="${i%3?'#c56050':'none'}" stroke-linecap="round" stroke-width="2"/>
 ${[2,5,9].includes(i)?'<g fill="none" stroke="#34293a" stroke-width="2.5"><circle cx="36" cy="52" r="10"/><circle cx="64" cy="52" r="10"/><path d="M46 51h8M26 51l-7-3m55 3 7-3"/></g>':''}
 ${[0,3,7].includes(i)?'<path d="M16 47C10-5 90-5 84 47" fill="none" stroke="#fff" stroke-width="6"/><g fill="#f8fffd" stroke="#65758c" stroke-width="1.4"><rect x="9" y="41" width="13" height="23" rx="6"/><rect x="78" y="41" width="13" height="23" rx="6"/></g>':''}
 ${[4,8].includes(i)?`<path d="M20 35Q18 7 50 7Q81 7 80 35Z" fill="${i===4?'#ea632e':'#e24965'}"/><rect x="15" y="29" width="69" height="12" rx="5" fill="${i===4?'#ff804d':'#f76a85'}"/><rect x="43" y="31" width="14" height="7" rx="1" fill="white"/>`:''}</g></svg>`
}
function mascot(tone='#05b999',mini=false){
return `<svg viewBox="0 0 140 130" class="mascot" aria-hidden="true">
<path d="M35 108L18 124 19 99C-10 58 25 20 66 20c39-2 69 28 58 61q-19 46-89 27" fill="${tone}" stroke="#fff" stroke-width="5"/>
<ellipse cx="43" cy="72" rx="7" ry="4" fill="#ffbca3"/><ellipse cx="96" cy="72" rx="7" ry="4" fill="#ffbca3"/>
<path d="M49 53v9M89 53v9M61 69q9 12 17 0" stroke="#073d40" stroke-linecap="round" fill="none" stroke-width="6"/>
${mini?'':'<path d="M12 63Q12 9 70 9T128 68" fill="none" stroke="#16404a" stroke-width="9"/><g stroke="#16404a" stroke-width="5" fill="#eaff87"><rect x="4" y="55" width="20" height="36" rx="10"/><rect x="116" y="55" width="20" height="36" rx="10"/></g>'}</svg>`
}
function sunset(){
 let seed=236, rand=()=>((seed=seed*16807%2147483647)/2147483647)
 const times=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
 const windows=(x,y,c,r)=>times(r,j=>times(c,i=>`<rect x="${x+i*16}" y="${y+17*j}" height="8" width="10" fill="${rand()>.75?'#ffca88':'#40415d'}"/>`))
 const cloud=(x,y,w,h,fill)=>`<g transform="translate(${x} ${y}) scale(${w} ${h})" fill="${fill}">${times(50,()=>{let x=rand()*100;return `<ellipse cx="${x}" cy="${-(1-Math.abs(x-50)/50)*rand()*10}" rx="${3+rand()*8}" ry="${rand()*4}"/>`})}</g>`
 return `<svg class="scene" viewBox="0 0 700 360" role="img" aria-label="晚霞下的校园和球场插画"><defs>
 <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#5472b6"/><stop offset=".32" stop-color="#dd9ac0"/><stop offset=".6" stop-color="#ff987d"/><stop offset="1" stop-color="#ffd68d"/></linearGradient>
 <radialGradient id="sun"><stop stop-color="#ffffca"/><stop offset=".32" stop-color="#ffcd72" stop-opacity=".95"/><stop offset="1" stop-color="#ff9843" stop-opacity="0"/></radialGradient>
 <filter id="noise"><feTurbulence type="fractalNoise" baseFrequency=".65" numOctaves="3" stitchTiles="stitch"/></filter></defs>
 <path fill="url(#sky)" d="M0 0h700v360H0z"/><circle cx="430" cy="218" r="168" fill="url(#sun)"/>
 ${cloud(0,81,2.6,2.8,'#f5a9b9')}${cloud(424,99,3.2,2.6,'#ffc5bb')}${cloud(490,82,3.3,4,'#9978ab')}${cloud(103,155,2.7,1.2,'#ffd0ac')}${cloud(-20,66,2.3,3,'#9773a3')}
 ${times(120,()=>`<ellipse cx="${rand()*700}" cy="${rand()*161+50}" rx="${rand()*35}" ry="${rand()*1.2}" fill="#ffdfa8" opacity=".38"/>`)}
 <circle cx="430" cy="218" r="33" fill="#fffbd3"/><g fill="none" stroke="#594460" stroke-width="2">${times(7,()=>`<path transform="translate(${315+rand()*102} ${73+rand()*68}) scale(${.38+rand()*.48})" d="M-11-5Q-3-5 0 0Q3-8 11-7"/>`)}</g>
 <path fill="#a76282" d="M0 240L110 187 320 252 452 231 465 237 546 193 609 227 700 192V360H0Z"/>
 <path fill="#73526f" d="M0 207L116 201 179 234 248 207 312 224 418 251 521 225 589 241 700 173V360H0Z"/>
 <path fill="#53435e" d="M0 155h60v-24h53v19h24v131H0ZM123 194h118v-12h30v22h51v74H123ZM565 221h135v72H565Z"/>
 <path fill="#d58479" d="M138 150l25 12v112h-25zM322 204l10 6v73h-10z"/>
 ${windows(0,161,8,6)}${windows(171,212,9,4)}${windows(570,228,8,4)}
 <path d="M0 275H700V360H0Z" fill="#353450"/>
 ${times(110,()=>`<circle fill="#353450" cx="${rand()*700}" cy="${277-rand()*9}" r="${rand()*19}"/>`)}
 <path fill="#745270" d="M0 304h700v56H0Z"/><path d="M0 316h700M0 336Q124 301 700 321M0 354Q124 302 700 329" stroke="#d88981" stroke-width="2" fill="none"/>
 <g stroke="#292b47" fill="none"><path stroke-width="5" d="M270 302V122h-60v16M531 327V66h82v22"/><path stroke-width="3" d="M270 150l-32-28M531 106l42-40M531 66v-8"/><path d="M0 67Q164 154 270 122M530 66Q600 96 700 81"/></g>
 <path d="M199 138h23m378-50h26" stroke="#ffeec7" stroke-width="6" stroke-linecap="round"/>
 <g fill="#272d49">${times(7,()=>`<g transform="translate(${220+rand()*273} ${292+rand()*17})"><circle cy="-14" r="3.5"/><path d="M-3-11H3L5 4 8 17 5 17 0 5-4 17-7 17-4 2Z"/></g>`)}
 ${times(290,()=>{let x=rand()*154;return `<circle cx="${700-x}" cy="${rand()*210+95+x*.9}" r="${rand()*22}"/>`})}</g>
 <path d="M0 360V96L36 230 105 334 241 360M700 360V242L496 360" fill="#222945"/>
 ${times(130,()=>`<circle fill="#222945" cx="${rand()*85}" cy="${rand()*160+211}" r="${rand()*16}"/>`)}
 <path d="M0 0h700v360H0z" filter="url(#noise)" opacity=".13"/></svg>`
}
function planet(){
return `<svg class="planet" viewBox="0 0 190 152" aria-hidden="true"><defs>
 <radialGradient id="glow" cx=".25" cy=".17" r=".92"><stop stop-color="#f2ffcf"/><stop offset=".4" stop-color="#8affc7"/><stop offset=".83" stop-color="#14bea0"/><stop offset="1" stop-color="#128889"/></radialGradient>
 <clipPath id="orb"><circle cx="105" cy="77" r="46"/></clipPath></defs>
 <g transform="rotate(-24 105 77)"><ellipse cx="105" cy="77" rx="84" ry="17" stroke="#bdff96" stroke-width="7" fill="none"/>
 <circle cx="105" cy="77" r="46" fill="url(#glow)"/><path clip-path="url(#orb)" d="M40 33q67 39 133 4M53 54q42 25 128 5M36 92q51 28 135 2M27 104q91 30 147 3" stroke="white" opacity=".2" stroke-width="6" fill="none"/>
 <path d="M21 77a84 17 0 0 0 168 0" stroke="#d4ff8e" stroke-width="7" fill="none"/></g>
 <path fill="#fff" d="M43 21q1 12 12 13-11 1-12 13-1-12-12-13 11-1 12-13M164 91q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9"/><circle cx="53" cy="127" r="4" fill="#d4ff90"/><circle cx="147" cy="17" r="5" fill="#8eebdb"/></svg>`
}

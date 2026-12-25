// One card at rest. Bookend copies allow either swipe direction at the wrap.
const deck=$('deck'),campus=deck.parentElement
const realCards=Array.from(deck.children)
function mirror(card){
 const copy=card.cloneNode(true)
 copy.tabIndex=-1
 copy.setAttribute('aria-hidden','true')
 copy.onclick=card.onclick
 return copy
}
deck.prepend(mirror(realCards.at(-1)))
deck.append(mirror(realCards[0]))
const reduce=matchMedia('(prefers-reduced-motion: reduce)')
let timer,settle,held=false,inView=false,manualUntil=0,focused=false,paused=false
const indexAt=()=>Math.round(deck.scrollTop/deck.clientHeight)
function display(i,behavior){
 if(!deck.clientHeight)return
 deck.scrollTo({top:i*deck.clientHeight,behavior})
}
function eligible(){
 return !paused&&!held&&!focused&&!document.hidden&&!opened&&inView&&!reduce.matches&&$('discover').classList.contains('active')
}
function schedule(){
 clearTimeout(timer)
 if(!eligible())return
 timer=setTimeout(()=>{
  if(eligible()){display(current+2,'smooth');schedule()}
 },Math.max(5000,manualUntil-Date.now()))
}
function manual(){
 manualUntil=Date.now()+10000
 schedule()
}
function jump(i){
 manual()
 display(1+Math.max(-1,Math.min(i,groups.length)),reduce.matches?'instant':'smooth')
}
function normalize(){
 if(held||!deck.clientHeight)return
 if(indexAt()===0||indexAt()===groups.length+1)display(current+1,'instant')
}
deck.onscroll=()=>{
 if(!deck.clientHeight)return
 select((indexAt()-1+groups.length)%groups.length)
 clearTimeout(settle)
 settle=setTimeout(normalize,110)
}
deck.onkeydown=e=>{
 if(e.key==='ArrowUp'||e.key==='ArrowDown'){
  e.preventDefault()
  jump(current+(e.key==='ArrowUp'?-1:1))
 }
}
campus.addEventListener('pointerdown',()=>{
 held=true;manual()
 display(indexAt(),'instant')
})
function release(){
 if(!held)return
 held=false;manual()
 setTimeout(normalize,140)
}
for(const event of ['pointerup','pointercancel','touchend'])window.addEventListener(event,release)
campus.addEventListener('touchmove',()=>{held=true;manual()},{passive:true})
campus.addEventListener('wheel',manual,{passive:true})
campus.addEventListener('focusin',e=>{focused=e.target.matches(':focus-visible');schedule()})
campus.addEventListener('focusout',()=>{focused=false;schedule()})
document.addEventListener('visibilitychange',()=>{held=false;schedule()})
reduce.addEventListener('change',schedule)
new IntersectionObserver(([entry])=>{
 inView=entry.intersectionRatio>=.8;schedule()
},{threshold:[.8]}).observe(campus)
new ResizeObserver(()=>display(current+1,'instant')).observe(deck)
select(0)
display(1,'instant')

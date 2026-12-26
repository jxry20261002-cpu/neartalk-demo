const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const [file,out]=process.argv.slice(2)
const errors=[]
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium'})
 try{
  const p=await b.newPage({hasTouch:true,isMobile:true,viewport:{width:390,height:844},reducedMotion:'reduce',deviceScaleFactor:2})
  p.on('pageerror',e=>errors.push(String(e)))
  await p.setContent(fs.readFileSync(file,'utf8'))
  await p.evaluate(()=>document.body.classList.add('clean'))
  for(const [width,height] of [[390,844],[320,640],[360,760],[430,932]]){
   await p.setViewportSize({width,height})
   for(const [i,n] of ['near','discover','messages','me'].entries()){
    await p.tap('nav button:nth-child('+(i+1)+')')
    await p.evaluate(()=>document.fonts.ready)
    const issues=await p.evaluate(()=>{
     const bad=[],main=document.querySelector('main')
     if(main.scrollWidth>main.clientWidth+1)bad.push('overflow')
     const rect=el=>el.getBoundingClientRect()
     const ls=[...document.querySelectorAll('.point,.me')].map(rect)
     if(ls.some((r,i)=>ls.slice(i+1).some(t=>Math.hypot(r.x+r.width/2-t.x-t.width/2,r.y+r.height/2-t.y-t.height/2)<(r.width+t.width)/2)))bad.push('overlap')
     if(ls.length&&main.scrollHeight>main.clientHeight+1)bad.push('radar scroll '+(main.scrollHeight-main.clientHeight))
     return bad
    })
    if(issues.length)errors.push({n,width,issues})
    await p.screenshot({path:path.join(out,n+width+'.png')})
   }
  }
  await p.tap('.who h1');assert(!await p.isVisible('dialog'))
  await p.tap('.who button');assert(await p.isVisible('dialog'))
  await p.tap('dialog button')
  await p.evaluate(()=>document.body.classList.remove('clean'))
  for(let i=1;i<=4;i++){
   await p.tap('nav button:nth-child('+i+')')
   await p.tap('#tools button');assert(await p.isVisible('.old'))
   await p.tap('#tools button');assert(!await p.isVisible('.old'))
  }
  await p.tap('nav button:first-child')
  for(const n of [2,5,10,20]){
   await p.tap('[data-act="range:'+n+'"]')
   const count=await p.locator('.point').count()
   assert.equal(count,n===2?4:n===5?7:9)
   for(let id=1;id<=count;id++){
    await p.tap('[data-act="select:'+id+'"]')
    assert.equal(await p.textContent('.chosen strong'),await p.textContent('.selected strong'))
   }
  }
  await p.tap('nav button:nth-child(2)')
  await p.tap('.hero button:nth-child(2)')
  assert.match(await p.textContent('.hero small'),/02 厅/)
  await p.tap('.picture')
  await p.tap('dialog button')
  await p.tap('nav button:nth-child(3)')
  await p.fill('input','小满')
  assert.equal(await p.locator('.chat').count(),1)
  assert.deepEqual(errors,[])
  console.log('PASS 16 concept views, 4 comparisons, and profile tap targets')
 }finally{await b.close()}
})()

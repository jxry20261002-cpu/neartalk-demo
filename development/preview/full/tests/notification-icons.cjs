// Inspect the compiled VectorDrawables. This checks the mask, not vendor SystemUI.
'use strict'
const {execFileSync}=require('node:child_process'),assert=require('node:assert/strict')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path')
const [apk,out]=process.argv.slice(2)
const aapt=path.join(process.env.ANDROID_HOME||process.env.ANDROID_SDK_ROOT,'build-tools/35.0.0/aapt')
const xml=name=>execFileSync(aapt,['dump','xmltree',apk,'res/drawable/'+name+'.xml'],{encoding:'utf8'})
const paths=s=>Array.from(s.matchAll(/android:pathData\([^)]+\)="([^"]+)"/g),m=>m[1])
const small=xml('ic_notify'),launcher=xml('bubble')
const [mask]=paths(small),[bubble,letter,dot]=paths(launcher)
const colors=Array.from(launcher.matchAll(/android:(?:fill|stroke)Color.*0xff([0-9a-f]{6})/gi),m=>'#'+m[1])
assert.deepEqual(colors.map(c=>c.toLowerCase()),['#24282d','#ffffff','#45ac9c'])
assert.match(small,/android:fillType.*0x1$/m)
assert(mask.startsWith(bubble)&&letter&&dot,'notification and launcher silhouettes diverged')
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium'})
 try{
  const page=await browser.newPage({viewport:{width:424,height:216},deviceScaleFactor:2})
  await page.evaluate(({mask,bubble,letter,dot,colors})=>{
   document.body.style.margin=0
   for(const dark of [false,true]){
    const canvas=document.createElement('canvas')
    canvas.width=848;canvas.height=216;canvas.style.cssText='width:424px;height:108px;display:block'
    document.body.append(canvas)
    const ctx=canvas.getContext('2d'),shape=new Path2D(mask)
    if(!ctx.isPointInPath(shape,7,22,'evenodd')||ctx.isPointInPath(shape,15,23,'evenodd')||
       ctx.isPointInPath(shape,35,10,'evenodd'))throw Error('missing bubble or filled n/dot')
    ctx.scale(2,2)
    ctx.fillStyle=dark?'#182220':'#f4f7f6';ctx.fillRect(0,0,424,108)
    for(const [x,size] of [[55,72],[143,24],[205,18],[269,16]]){
     ctx.save();ctx.translate(x-size/2,54-size/2);ctx.scale(size/48,size/48)
     ctx.fillStyle=dark?'white':'#24282d';ctx.fill(shape,'evenodd');ctx.restore()
    }
    ctx.translate(360,54);ctx.fillStyle='white';ctx.beginPath();ctx.arc(0,0,40,0,2*Math.PI);ctx.fill()
    ctx.scale(1.2,1.2);ctx.translate(-24,-24)
    ctx.fillStyle=colors[0];ctx.fill(new Path2D(bubble))
    ctx.strokeStyle=colors[1];ctx.lineWidth=6;ctx.lineCap='round';ctx.stroke(new Path2D(letter))
    ctx.fillStyle=colors[2];ctx.fill(new Path2D(dot))
   }
  },{mask,bubble,letter,dot,colors})
  fs.mkdirSync(out,{recursive:true})
  await page.screenshot({path:path.join(out,'notification-icons.png')})
  console.log('PASS packaged notification mask and launcher silhouette')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

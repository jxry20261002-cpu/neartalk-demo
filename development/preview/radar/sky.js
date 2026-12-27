// Decorative procedural clouds. No remote images, map tiles or user data.
function ntSky(){
 const canvas=document.createElement('canvas')
 canvas.width=360;canvas.height=680
 canvas.setAttribute('aria-hidden','true')
 canvas.id='skyArt'
 $('shell').prepend(canvas)

const ctx=canvas.getContext('2d'),w=360,h=680,m=ctx.createImageData(w,h)
let seed=93476;const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296),arr=Float32Array.from({length:65536},rand)
function noise(x,y){let i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);let k=i+256*j;return ((1-u)*arr[k&65535]+u*arr[(k+1)&65535])*(1-v)+((1-u)*arr[(k+256)&65535]+u*arr[(k+257)&65535])*v}
function fb(x,y){let z=0,m=.6;for(let i=0;i<5;i++){z+=m*(noise(x,y)-.5);m*=.48;let t=x;x=1.73*t-1.06*y;y=1.06*t+1.73*y}return z}
let colors=[[0,218,237,251],[.14,190,216,236],[.31,117,157,191],[.48,81,128,163],[.64,96,140,174],[.8,142,171,196],[1,191,214,231]]
for(let j=0,k=0;j<h;j++){let y=j/h,p=colors.findIndex(a=>a[0]>y),a=colors[p-1],b=colors[p],u=(y-a[0])/(b[0]-a[0])
for(let i=0;i<w;i++,k+=4){let x=i/w,cloud=fb(x*2.8,10*y+x*.67),high=fb(4*x+cloud,16*y+cloud*.8)
let f=Math.exp(-Math.pow((y-.184+.06*x+.044*cloud)/.105,2)),light=Math.max(0,.43+cloud+high*.67-x*.21)*f
let haze=Math.exp(-Math.pow((y-.635-.06*x+.045*cloud)/.09,2))*Math.max(.06,.65+cloud+high*.28)
let base=(rand()-.5)*3+cloud*11+high*8+7*Math.sin(x*5+y*10)
for(let q=0;q<3;q++)m.data[k+q]=a[q+1]*(1-u)+b[q+1]*u+base+light*[64,44,26][q]+haze*[40,27,20][q]
m.data[k+3]=255}}
ctx.putImageData(m,0,0)
}
// Draw the clouds only once. Copy the image at startup without delaying the skip gesture.
if($('mintStart')&&!$('mintStart').hidden)requestAnimationFrame(()=>{
 const intro=$('mintStart')
 if(!intro||intro.hidden)return
 if(!$('skyArt'))ntSky()
 const art=$('skyArt'),copy=document.createElement('canvas')
 copy.width=art.width;copy.height=art.height;copy.getContext('2d').drawImage(art,0,0)
 intro.prepend(copy)
})

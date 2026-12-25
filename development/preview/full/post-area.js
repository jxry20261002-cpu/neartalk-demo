// Inserted in the post composer's scope. Keep the visible locality in the
// moderated post body so older clients show it too. No location in storage.
const areaButton=get('postArea'),areaLabel=get('postAreaLabel'),areaOptions=get('areaOptions')
const areaInput=get('areaManual'),areaHelp=get('areaHelp')
const broadName=/^[一-龥]{1,16}(?:市|州|盟|地区|区|县|旗)(?: · [一-龥]{1,16}(?:区|县|旗))?$/u
const areaLine=/\n📍 ([^\n]+)$/u
let locality='',serial=0,areaTimer,looking=false
function areaSuffix(){return locality?'\n📍 '+locality:''}
function paintArea(){
 areaButton.classList.toggle('located',!!locality)
 areaLabel.textContent=looking?'定位中，点此取消':locality?locality+'  ×':'添加位置'
 areaButton.setAttribute('aria-expanded',String(!areaOptions.hidden))
 areaButton.setAttribute('aria-label',locality?'移除位置 '+locality:areaLabel.textContent)
}
function setArea(name){
 ++serial;clearTimeout(areaTimer)
 if(looking)window.Geo?.cancelPostArea?.()
 looking=false;locality=name
 areaOptions.hidden=true;areaInput.value=''
 paintArea();renderComposer()
}
areaButton.onclick=()=>{
 if(looking||locality)return setArea('')
 areaOptions.hidden=!areaOptions.hidden
 areaHelp.textContent='仅为这条动态获取大致位置，系统地名服务可能联网。仅发布显示的地名，不开启附近展示。'
 paintArea()
}
get('areaUse').onclick=()=>{
 const name=areaInput.value.trim()
 if(!broadName.test(name)||/[路街镇村巷楼栋号]|(小区|社区|园区)$/.test(name)){
  areaHelp.textContent='请只填写城市或区县名，例如济南市、长清区。';return
 }
 setArea(name)
}
get('areaLocate').onclick=()=>{
 const ticket=++serial
 looking=true;areaOptions.hidden=true;paintArea();renderComposer()
 areaTimer=setTimeout(()=>window.ntPostArea(ticket,''),24000)
 try{Geo.postArea(ticket)}catch{window.ntPostArea(ticket,'')}
}
window.ntPostArea=(ticket,name)=>{
 if(!looking||ticket!==serial||!get('composer').classList.contains('show'))return
 if(broadName.test(name))return setArea(name)
 setArea('');areaOptions.hidden=false;paintArea()
 areaHelp.textContent='暂时无法获取地名。可手填城市、区县，或不带位置发布。'
}
function appendPostText(box,text){
 const match=text.match(areaLine)
 if(!match||!broadName.test(match[1])){box.append(make('p','post-text',text));return}
 box.append(make('p','post-text',text.slice(0,match.index)))
 const label=make('span','post-locality',match[1])
 label.prepend(areaButton.querySelector('svg').cloneNode(true))
 box.append(label)
}
window.pausePosts=()=>setArea('')
get('commentSheet').addEventListener('click',e=>{
 if(e.target===get('commentSheet')||(!get('commentText').value.trim()&&!e.target.closest('button,input,form,a,textarea,details'))){
  get('commentText').blur();hide('commentSheet')
 }
})

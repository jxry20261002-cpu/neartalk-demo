// Submitted as plain post text so old clients and moderation see the same location.
const areaInput=get('areaManual')
const areaName=()=>areaInput.value.trim()
const areaSize=()=>Array.from(areaName()).length
const areaInvalid=()=>areaSize()>30||/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(areaName())
function areaSuffix(){return areaName()?'\n📍 发布于：'+areaName():''}
function paintArea(){
 const invalid=areaInvalid()
 areaInput.disabled=body.disabled
 areaInput.setAttribute('aria-invalid',String(invalid))
 get('areaCount').textContent=areaSize()+'/30'
 get('areaOptions').classList.toggle('invalid',invalid)
 get('areaHelp').textContent=invalid?(areaSize()>30?'地点最多填写 30 个字符。':'请移除地点中的特殊控制字符。'):'地点随动态公开，请勿填写住址或宿舍号。'
}
areaInput.oninput=renderComposer
// Keep location with the body for this session. Never write it to disk.
window.pausePosts=()=>{}
function revealArea(){
 if(document.activeElement!==areaInput)return
 requestAnimationFrame(()=>{
  if(document.activeElement===areaInput)get('areaOptions').scrollIntoView({block:'center'})
 })
}
areaInput.addEventListener('focus',revealArea)
window.addEventListener('resize',revealArea)
window.visualViewport?.addEventListener('resize',revealArea)
const broadName=/^[一-龥]{1,16}(?:市|州|盟|地区|区|县|旗)(?: · [一-龥]{1,16}(?:区|县|旗))?$/u
const areaLine=/\n📍 ([^\n]+)$/u
function appendPostText(box,text){
 const match=text.match(areaLine)
 const name=match?.[1]||''
 const manual=name.startsWith('发布于：')&&name.length>4&&Array.from(name.slice(4)).length<=30
 if(!manual&&!broadName.test(name)){box.append(make('p','post-text',text));return}
 box.append(make('p','post-text',text.slice(0,match.index)))
 const label=make('div','post-locality',manual?name:'发布于：'+name)
 label.prepend(get('areaOptions').querySelector('svg').cloneNode(true))
 box.append(label)
}
get('commentSheet').addEventListener('click',e=>{
 if(e.target===get('commentSheet')||(!get('commentText').value.trim()&&!e.target.closest('button,input,form,a,textarea,details'))){
  get('commentText').blur();hide('commentSheet')
 }
})

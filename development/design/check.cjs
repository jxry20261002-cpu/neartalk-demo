'use strict'
// A small, dependency-free guard for CSS declarations in WebView sources.
// It does not rewrite scripts, media query thresholds, SVG paths or JS coordinates.
const fs=require('node:fs'),assert=require('node:assert/strict')
process.chdir(require('node:path').resolve(__dirname,'..'))
const project=fs.existsSync('AGENTS.md')?'.':'..'
const read=f=>fs.readFileSync(project+'/'+f,'utf8')
const skill='.agents/skills/neartalk-design/SKILL.md'
assert.match(read(skill),/^---\r?\nname: neartalk-design\r?\ndescription: .+\r?\n---/)
for(const entry of ['AGENTS.md','CLAUDE.md']){
 assert(read(entry).includes('DESIGN.md')&&read(entry).includes(skill),entry+' must link design instructions')
}
assert(read('DESIGN.md').includes('design/render.sh')&&read(skill).includes('design/render.sh'))
const sheet='app/assets/nine.css'
const root=fs.readFileSync(sheet,'utf8').match(/:root\s*\{([^}]*)\}/)[1]
const palette=new Map(),names=new Map()
for(const [,key,kind,n] of root.matchAll(/--((space|text|radius|size)-[\w-]+):\s*(\d+)px;/g)){
 assert(!names.has(key)&&!palette.has(kind+n),'Duplicate step: '+key)
 names.set(key,n);palette.set(kind+n,key)
}
assert.equal(names.get('size-touch'),'48')
const props=/(^|[;{"'\x60]\s*)(padding(?:-[\w-]+)?|margin(?:-[\w-]+)?|(?:row-|column-)?gap|font(?:-size)?|border(?:-[a-z-]+)?-radius|(?:(?:max|min)-)?(?:width|height|inline-size|block-size)|flex-basis)\s*:(\s*)([^;{}"'\x60<>]+)/gim
const legacy=JSON.parse(fs.readFileSync('design/geometry.json','utf8'))
const exceptions={},errors=[]
const registry = /--(?:text|size|space|radius)-[\w-]+\s*:/
function checkDefinitions(file,source){
 const local=file===sheet?source.replace(root,''):source
 if(registry.test(local))errors.push(file+' design token override outside :root')
}
function convert(file,source,fix=false){
 const standalone=file==='preview/ops/console.js'
 return source.replace(props,(original,start,prop,space,value,offset)=>{
  const kind=/^font/.test(prop)?'text':prop.endsWith('radius')?'radius':/^(padding|margin)|gap$/.test(prop)?'space':'size'
  const where=file+':'+(1+(source.slice(0,offset).match(/\n/g)||[]).length)
  const updated=value.replace(/var\(\s*--((?:text|size|space|radius)-[\w-]+)\s*(?:,\s*([^)]*))?\)|(?<![\w.])(-?(?:\d*\.)?\d+)(px|r?em)\b/gi,(raw,key,fallback,n,unit)=>{
   if(key){
    if(!names.has(key)||fallback&&names.get(key)+'px'!==fallback)errors.push(where+' invalid token '+raw)
    return raw
   }
   const name=unit==='px'&&palette.get(kind+Math.abs(n))
   if(name&&fix){
    const ref='var(--'+name+(standalone?','+Math.abs(n)+'px':'')+')'
    return n<0?'calc(-1 * '+ref+')':ref
   }
   const id=file+' '+prop+' '+raw
   exceptions[id]=(exceptions[id]||0)+1
   if(exceptions[id]>(legacy[id]||0))errors.push(where+' '+prop+' '+raw+(name?' → var(--'+name+')':' requires review'))
   return raw
  })
  return updated===value?original:start+prop+':'+space+updated
 })
}
const files=fs.globSync(['app/assets/**/*.{html,css,js}','preview/{full,radar,ops}/**/*.{css,html,js}'])
 .filter(f=>!['app/assets/leaflet.css','app/assets/leaflet.js'].includes(f)).sort()
for(const file of files){
 const s=fs.readFileSync(file,'utf8')
 checkDefinitions(file,s)
 const updated=convert(file,s,process.argv.includes('--fix'))
 if(s!==updated)fs.writeFileSync(file,updated)
}
for(const [id,count] of Object.entries(legacy)){
 if((exceptions[id]||0)<count)errors.push('Remove unused legacy allowance: '+id)
}
if(errors.length)throw Error(errors.slice(0,20).join('\n')+'\n'+errors.length+' unapproved design values')
assert.equal(convert('fixture.css','.a{gap:8px;padding:0 12px;min-height:48px}',true),'.a{gap:var(--space-8);padding:0 var(--space-12);min-height:var(--size-touch)}')
convert('fixture.css','.a{margin:13px;border-radius:7px;font-size:1.7rem;width:91px;gap:var(--space-99)}')
checkDefinitions('fixture.css','.a{--space-8:13px}')
assert.equal(errors.length,6)
console.log('PASS design tokens:',names.size,'steps,',files.length,'sources, negative checks and safe fixes')

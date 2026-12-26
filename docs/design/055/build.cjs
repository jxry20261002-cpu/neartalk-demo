// Usage: node build.cjs <0.9.54 visual directory> <output.html>
const fs=require('node:fs'),path=require('node:path')
const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8')
const [src,out]=process.argv.slice(2)
const tokens=read('../../../development/app/assets/nine.css').split('}')[0]+'}'
const original=['radar','discover','messages','me'].map(n=>'data:image/png;base64,'+fs.readFileSync(path.join(src,n+'-390x844.png')).toString('base64'))
fs.writeFileSync(out,`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'; script-src 'unsafe-inline';img-src data:"><title>NearTalk · 四页设计预览</title>
<style>${tokens}${read('style.css')}</style><body><div id="tools"></div><div id="phone"></div><dialog></dialog><div role="status" id="toast"></div>
<script>const original=${JSON.stringify(original)}
${read('art.js')}
${read('app.js')}</script></body></html>`)

from pathlib import Path
from html import escape
from base64 import b64encode
import json,re,shutil
data=json.loads(Path('data.json').read_text())
people=[
 ['小满','西北 · 约 2 公里内','喜欢海边散步，爱拍晚霞。','天气真好，今晚去看日落吧。'],
 ['阿远','东北 · 约 5 公里内','跑步、咖啡，还有城市漫游。','今天发现了一家有天台的咖啡馆。'],
 ['年糕','西 · 约 5 公里内','家有一只很爱晒太阳的橘猫。','窗台又被小家伙承包了。'],
 ['南风','西南 · 约 2 公里内','周末爬山，偶尔徒步。','周六去走一条新的绿道。'],
 ['阿哲','东南 · 约 2 公里内','摄影爱好者，随身带着相机。','今天的云好漂亮，想试试延时摄影。'],
 ['一栗','东 · 约 5 公里内','爱看展，也爱烤面包。','终于烤出了松松软软的吐司。'],
 ['林夕','南 · 约 10 公里内','唱片、骑行、随手拍。','沿湖骑了半圈，刚好赶上晚霞。'],
 ['雪球','南 · 约 10 公里内','和狗狗一起散步。','公园里又开花了。'],
 ['小禾','南 · 约 10 公里内','耳机里总有一首歌。','今天在路上听了好多老歌。']]
avatars=''
for k,x,y,w,line,style in [(0,29,23,17,'一起看日落吗？','has'),(1,81,22,12,'',''),(2,7.5,52,11,'',''),(5,91,46,14,'','has'),(3,24,76,13,'',''),(4,71,74,16,'我带相机！','alt has'),(8,54,91,10,'','')]:
 avatars+=f'<button class="avatar {style}" style="--x:{x}%;--y:{y}%;--size:{w}%" data-open="profile" data-person="{k}" aria-label="查看{people[k][0]}的示例资料"><span class="face f{k}"></span>'+('<b>'+line+'</b>' if line else '')+'</button>\n'
legal=''
for key,(title,pages) in data.items():
 legal+=f'<template id="{key}"><div class="eyebrow">内测草案 · 尚未生效</div><h2>{title}</h2><div class="index">'
 for n,(h,intro,body) in enumerate(pages):legal+=f'<button data-to="{n}">{n+1}　{h}</button>'
 legal+='</div>'
 i=0
 for n,(h,intro,body) in enumerate(pages):
  legal+=f'<h3 tabindex="-1">{n+1}　{h}</h3><p>{intro}</p>'
  for t in body:
   if t.startswith('## '):
    i+=1;legal+=f'<h4>{i:02}　{escape(t[3:])}</h4>'
   else:legal+=f'<p>{escape(t)}</p>'
 legal+='<div class="actions"><a href="#terms">查看用户协议 ↗</a></div>' if key=='privacy' else '<div class="actions"><a href="#privacy">查看隐私政策 ↗</a></div>'
 legal+='</template>\n'
source=Path('source')
doc=(source/'template.html').read_text().replace('%%LEGAL%%',legal).replace('%%AVATARS%%',avatars).replace('%%CSS%%',(source/'style.css').read_text()).replace('%%JS%%',(source/'app.js').read_text()).replace('%%PEOPLE%%',json.dumps(people,ensure_ascii=False))
assert '%%' not in doc
Path('site/index.html').write_text(doc)
shutil.copytree(source/'assets','site/assets',dirs_exist_ok=True,ignore=shutil.ignore_patterns('*.png'))
for asset in (source/'assets').iterdir():
 if asset.suffix=='.png':continue
 mime='image/webp' if asset.suffix=='.webp' else 'video/mp4'
 doc=doc.replace('assets/'+asset.name,'data:'+mime+';base64,'+b64encode(asset.read_bytes()).decode())
Path('deliver/NearTalk.html').write_text(doc)

"""Generate local privacy disclosures without external requests. Run from candidate115."""
from pathlib import Path
from html import escape
import sys
def chapter(group):
    h,lead,*lines=group.strip().splitlines()
    content=['<details class="policy-part"><summary>'+escape(h)+'</summary>', '<p class="policy-intro">'+escape(lead)+'</p>']
    for t in lines:
        if t.startswith('## '):
            content.append('<h4>'+escape(t[3:])+'</h4>')
        else:
            content.append('<p>'+escape(t)+'</p>')
    return '\n'.join(content+['</details>'])
source=Path('policy/privacy.txt').read_text().split('\n',1)[1].split('\n%%\n')
assert len(source)==5
parts='\n'.join(chapter(source[i]) for i in [2,1,3,0,4])
file=Path('stage/assets/index.html')
old=result=file.read_text()
for section in ('join','settings'):
    start='<!-- policy:'+section+' -->'
    end='<!-- end:'+section+' -->'
    first,rest=result.split(start)
    _,last=rest.split(end)
    result=first+start+'\n'+parts+'\n'+end+last
if '--check' in sys.argv:
    if old!=result:raise SystemExit('Rebuild the embedded privacy chapters with python3 policy/render.py')
else:
    file.write_text(result)

from pathlib import Path
import json
data={}
for key in ['privacy','terms']:
 title,text=Path(key+'.txt').read_text().strip().split('\n',1)
 pages=[]
 for part in text.split('\n%%\n'):
  h,intro,*body=part.strip().splitlines()
  pages.append([h,intro,body])
 data[key]=[title,pages]
Path('data.json').write_text(json.dumps(data,ensure_ascii=False))

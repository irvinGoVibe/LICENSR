from bs4 import BeautifulSoup
from urllib.parse import urljoin, urlsplit
from urllib.request import urlopen
from urllib.error import HTTPError
from pathlib import Path
import re
base='http://localhost:3429'; root=Path('public'); targets=set()
for file in [root/'brand-kit/logobook/index.html',root/'brand-kit/brandbook/index.html']:
 page=base+'/'+str(file.relative_to(root)); soup=BeautifulSoup(file.read_text(),'html.parser')
 for t in soup.find_all(True):
  for a in ('src','href','poster'):
   u=t.get(a,'')
   if u and not u.startswith(('#','data:','mailto:','http:','https:')): targets.add(urljoin(page,u).split('#')[0].split('?')[0])
 for style in soup.find_all('style'):
  for u in re.findall(r'url\(["\']?([^"\')]+)',style.get_text()):
   if not u.startswith(('#','data:')):targets.add(urljoin(page,u))
for file in (root/'brand-kit/brandbook/brandbook').glob('*.css'):
 page=base+'/'+str(file.relative_to(root))
 for u in re.findall(r'url\(["\']?([^"\')]+)',file.read_text()):
  if not u.startswith(('#','data:')):targets.add(urljoin(page,u))
results=[]
for url in sorted(targets):
 try:
  with urlopen(url,timeout=10) as r: status=r.status
 except HTTPError as e:status=e.code
 except Exception as e:status=str(e)
 results.append((status,url))
Path('qa/brand/asset-status.txt').write_text(''.join(f'{status} {url}\n' for status,url in results))
errors=[x for x in results if x[0]!=200];print(f'{len(results)} requests, {len(errors)} errors');print(*errors,sep='\n')

from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width in [375,1280]:
  p=b.new_page(viewport=dict(width=width,height=850))
  p.set_default_timeout(3000)
  p.on('pageerror',lambda e: print(e))
  hits=[]
  def mock(r):
   url=r.request.url
   response=[]
   if '/token' in url: response=dict(access_token='test',refresh_token='test',expires_in=3600,user=dict(id='demo'))
   if 'people?' in url: response=dict(id='demo',full_name='Anna Jensen')
   if 'my_upcoming' in url:
    hits.append(url)
    if width==375: response=[dict(event_id='1',title='Regional samling',starts_at='2027-01-02T09:00:00Z')]
   r.fulfill(json=response)
  p.route('**/auth/**',mock);p.route('**/rest/**',mock);p.route('**/calendar/**',mock)
  p.goto('http://localhost:4173/')
  p.fill('[type=email]','demo@example.org')
  p.fill('[type=password]','example')
  p.click('button')
  p.get_by_text('Hej Anna').wait_for()
  p.get_by_text('Regional samling' if width==375 else 'Du har ingen kommende aktiviteter.').wait_for()
  p.evaluate('window.marker=1')
  for path in ['/aktiviteter','/kalender','/']:
   p.click(f'nav a[href="{path}"]')
   assert p.evaluate('window.marker===1 && document.documentElement.scrollWidth<=innerWidth')
  assert len(hits)==1
  p.go_back()
  p.wait_for_url('**/kalender')
  p.click('header button')
  p.wait_for_selector('form')
  print(width,'ok')

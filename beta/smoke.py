from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width in [375,1280]:
  p=b.new_page(viewport=dict(width=width,height=850))
  p.set_default_timeout(3000)
  p.on('pageerror',lambda e: print(e))
  hits=[];saved=[];count=3 if width==375 else 6
  def mock(r):
   url=r.request.url
   response=[]
   if '/token' in url: response=dict(access_token='test',refresh_token='test',expires_in=3600,user=dict(id='demo'))
   if 'people?' in url: response=dict(id='demo',full_name='Anna Jensen')
   if 'my_coach_roster' in url and width==1280: response=[dict(athlete_id='other',full_name='Bo')]
   if 'statistics_discipline_catalog' in url: response=[dict(name='Demo',code='demo',can_record=True)]
   if 'discipline_segments?' in url: response=[dict(id=1,series_count=count,shots_per_series=10)]
   if 'record_discipline_result' in url: saved.append(r.request.post_data_json)
   if 'results?' in url: response=[dict(id=1,shot_date='2027-01-02',result_series=[dict(score=93)]*count)]
   if 'my_profile_setup' in url: response=[dict(required=False,confirmed=True,category='dame')]
   if '/discipline_catalog' in url: response=[dict(code='one',name='Demo 1',selectable=True),dict(code='two',name='Demo 2',selectable=True)]
   if '/events?' in url: response=dict(id='1',group_id='g',title='Samling',starts_at='2027-01-02T09:00:00Z',ends_at='2027-01-03T09:00:00Z')
   if width==1280 and ('group_memberships?' in url or 'group_role_grants?' in url): response=[dict(group_id='g',role='coach',status='active')]
   if 'visible_participant_shooting_times' in url: response=[dict(display_name='Ida',person_id='i',registration_status='registered')]
   if 'coach_event_all_participants' in url: response=[dict(display_name='Ida',person_id='i',participates_as_coach=True,participates_as_shooter=True)]
   if 'event_preregistration_status' in url: response=[dict(person_id='i',full_name='Ida',status='confirmed'),dict(person_id='k',full_name='Karl',status='pending')]
   if 'event_anonymous_participant_count' in url: response=0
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
  if width==375: p.get_by_text('Regional samling').click()
  else: p.evaluate("history.pushState({},'',location.pathname+'aktiviteter?id=1');dispatchEvent(new PopStateEvent('popstate'))")
  p.get_by_text('Deltagere',exact=True).click()
  p.get_by_text('1 deltager',exact=True).wait_for()
  assert p.get_by_text('Ida',exact=True).count()==1
  assert p.get_by_text('Afventer svar').count()==int(width==1280)
  p.get_by_label('Søg efter navn').fill('zz')
  p.get_by_text('Ingen navne matcher søgningen.').wait_for()
  p.get_by_text('← Tilbage til aktivitet').click()
  p.get_by_text('Samling',exact=True).wait_for()
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  p.get_by_text('Forside',exact=True).click()
  p.click('.cta')
  if width==1280: p.get_by_label('Skytte').select_option('other')
  for i in range(count): p.get_by_label('Serie '+str(i+1)).fill('93')
  p.get_by_text('Total · '+str(93*count)).wait_for()
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  p.click('fieldset button')
  p.get_by_text('Resultatet er gemt.').wait_for()
  assert saved[0]['p_result']['athlete_person_id']==('demo' if width==375 else 'other')
  assert len(saved[0]['p_series'])==count
  p.click('nav a[href="/statistik"]')
  p.wait_for_selector('.metric')
  assert p.locator('.metric strong').first.inner_text()==str(93*count)
  p.click('nav a[href="/min-profil"]')
  p.get_by_text('Ret oplysninger').click()
  p.get_by_label('Fødselsdato').fill('1999-03-03')
  p.get_by_text('Gem oplysninger').click()
  p.get_by_text('Oplysninger gemt.').wait_for()
  p.get_by_text('Vælg discipliner').click()
  p.get_by_label('Demo 1').check()
  p.get_by_label('Søg i discipliner').fill('2')
  p.get_by_text('Gem discipliner').click()
  p.get_by_text('Discipliner gemt.').wait_for()
  assert p.locator('li').first.inner_text()=='Demo 1'
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  for path in ['/aktiviteter','/kalender','/']:
   p.click(f'nav a[href="{path}"]')
   assert p.evaluate('window.marker===1 && document.documentElement.scrollWidth<=innerWidth')
  assert len(hits)==1
  p.go_back()
  p.wait_for_url('**/kalender')
  p.click('header button')
  p.wait_for_selector('form')
  print(width,'ok')

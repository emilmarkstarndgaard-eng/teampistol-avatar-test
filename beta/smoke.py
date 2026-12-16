import os
base=os.getenv("BETA_URL","http://127.0.0.1:4188/beta/")
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width in [375,1280]:
  p=b.new_page(viewport=dict(width=width,height=850))
  p.set_default_timeout(3000)
  errors=[]
  p.on('pageerror',lambda e: errors.append(str(e)))
  calls={}
  hits=[];saved=[];count=3 if width==375 else 6
  def mock(r):
   url=r.request.url
   response=[]
   if '/auth/v1/user' in url: response=dict(id='demo')
   if '/my_notifications' in url: response=[dict(id='n',title='Besked',body='Hej',created_at='2027-01-01')]
   if '/rpc/' in url: calls[url.split('/rpc/')[1]]=r.request.post_data_json
   if 'event_rides' in url: response=[dict(offer_id='ride',driver_name='Kai',departure_place='Stationen',booked=1,seats=3,departure_at='2027-01-02T07:00:00Z')]
   if 'my_event_ride_status' in url: response=[dict(offer_id='ride',is_driver=width==1280)]
   if 'coach_overnight_booking_overview' in url: response=[dict(night_date='2027-01-02',unanswered=1)]
   if 'coach_overnight_booking_details' in url: response=[dict(night_date='2027-01-02',athlete_name='Ida',person_id='i')]
   if 'search_club_directory' in url: response=[dict(id='new',name='Demo klub',country_code='DK')]
   if 'my_guest_result_choices' in url: response=[dict(group_id='g',guest_id='test',guest_name='Ada',group_name='Demo',approved=False)]
   if 'my_access_overview' in url: response=[dict(viewer_name='Ida',group_name='Demo',access_kind='group_coach',can_see_results=True)]
   if '/token' in url: response=dict(access_token='test',refresh_token='test',expires_in=3600,user=dict(id='demo'))
   if 'people?' in url: response=dict(id='demo',full_name='Anna Jensen')
   if 'my_coach_roster' in url and width==1280: response=[dict(athlete_id='other',full_name='Bo')]
   if 'statistics_discipline_catalog' in url: response=[dict(name='Demo',code='demo',can_record=True)]
   if 'discipline_segments?' in url: response=[dict(id=1,series_count=count,shots_per_series=10)]
   if 'record_discipline_result' in url: saved.append(r.request.post_data_json)
   if 'results?' in url: response=[dict(id=1,shot_date='2027-01-02',result_series=[dict(score=93,series_number=j+1,segment_id=1) for j in range(count)]),dict(id=2,shot_date='2027-01-01',result_series=[dict(score=92,series_number=j+1,segment_id=1) for j in range(count)])]
   if 'my_profile_setup' in url: response=[dict(required=False,confirmed=True,category='dame')]
   if '/discipline_catalog' in url: response=[dict(code='one',name='Demo 1',selectable=True),dict(code='two',name='Demo 2',selectable=True)]
   if '/events?' in url: response=dict(id='1',group_id='g',title='Samling',starts_at='2027-01-02T09:00:00Z',ends_at='2027-01-03T09:00:00Z')
   if '/events?' in url and 'id=eq.' not in url: response=[response]
   if width==1280 and ('group_memberships?' in url or 'group_role_grants?' in url): response=[dict(group_id='g',role='coach',status='active')]
   if 'visible_participant_shooting_times' in url: response=[dict(display_name='Ida',person_id='i',registration_status='registered')]
   if 'coach_event_all_participants' in url: response=[dict(display_name='Ida',person_id='i',participates_as_coach=True,participates_as_shooter=True)]
   if 'event_preregistration_status' in url: response=[dict(person_id='i',full_name='Ida',status='confirmed'),dict(person_id='k',full_name='Karl',status='pending')]
   if 'event_anonymous_participant_count' in url: response=0
   if 'my_upcoming' in url:
    hits.append(url)
    if width==375: response=[dict(event_id='1',title='Regional samling',starts_at='2027-01-02T09:00:00Z')]
   r.fulfill(json=response)
  p.route('**/storage/**',lambda r:r.fulfill(status=404,json={}) if r.request.method=='GET' else r.fulfill(json={'Key':'demo','Id':'123'}))
  p.route('**/auth/**',mock);p.route('**/rest/**',mock);p.route('**/calendar/**',mock)
  p.goto(base)
  p.fill('[type=email]','demo@example.org')
  p.fill('[type=password]','example')
  p.get_by_role('button',name='Log ind',exact=True).click()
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
  p.click('nav a[href$="/statistik"]')
  p.wait_for_selector('.metric')
  assert p.locator('.metric strong').first.inner_text()==str(93*count)
  p.get_by_label('Ældre resultat').click()
  p.get_by_text('Gennemsnit pr. serie').click()
  assert p.locator('details .metric').count()==count
  p.click('nav a[href$="/min-profil"]')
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
  p.get_by_text('Vælg klubber',exact=False).click()
  p.get_by_label('Søg i klubkataloget').fill('Demo')
  p.get_by_text('Tilføj',exact=True).click()
  p.get_by_role('combobox',name='Primær klub').select_option('new')
  p.get_by_text('Gem klubber').click()
  p.get_by_text('Klubberne er gemt.').wait_for()
  assert calls['set_my_clubs']['p_primary']=='new'
  p.get_by_text('Kontaktoplysninger',exact=True).click()
  p.fill('[name=phone]','12345678')
  p.get_by_text('Gem kontaktoplysninger').click()
  p.get_by_text('Ændringerne er gemt.').wait_for()
  p.get_by_text('Hvem har adgang?').click()
  p.get_by_text('Godkend adgang til resultater').click()
  p.get_by_text('Adgangen er opdateret.').wait_for()
  assert calls['set_my_guest_result_consent']['p_allow']
  for path in ['/aktiviteter','/kalender','/']:
   p.locator('nav a').filter(has_text={'/':'Forside','/aktiviteter':'Aktiviteter','/kalender':'Kalender'}[path]).click()
   assert p.evaluate('window.marker===1 && document.documentElement.scrollWidth<=innerWidth')
  assert len(hits)==1
  p.go_back()
  p.wait_for_url('**/kalender')
  p.click('header .bell')
  p.get_by_text('Besked',exact=True).wait_for()
  p.get_by_text('Markér som læst').click()
  p.get_by_text('Forside',exact=True).click()
  p.get_by_text('Flere funktioner',exact=True).click()
  p.get_by_text('Atletaftaler',exact=True).wait_for()
  p.wait_for_timeout(200)
  assert p.get_by_text('Atletoversigt',exact=True).count()==int(width==1280)
  p.click('nav a[href$="/aktiviteter"]')
  p.get_by_label('Periode').select_option('all')
  p.get_by_text('Samling',exact=True).click()
  p.get_by_text('Transport',exact=True).click()
  p.get_by_text('2 ledige pladser').wait_for()
  p.get_by_text('Jeg mangler transport').click()
  p.get_by_text('Gem transportbehov').click()
  p.get_by_text('Transportbehov gemt.').wait_for()
  assert calls['set_my_transport_need']['p_needed']
  if width==1280:
   p.get_by_text('Administrér bil').click()
   p.get_by_text('Gem kørsel').click()
   p.get_by_text('Kørslen er gemt.').wait_for()
   assert calls['update_my_ride']['p_offer_id']=='ride'
  else:
   p.get_by_text('Reservér plads').click()
   p.get_by_text('Din plads er reserveret.').wait_for()
  p.get_by_text('Tilbyd kørsel').click()
  p.fill('[name=place]','Torvet')
  assert p.locator('[name=departure] option').count()==3
  p.select_option('[name=departure]','2027-01-02')
  p.fill('[name=departureTime]','08:30')
  p.fill('[name=seats]','3')
  p.get_by_text('Gem kørsel').click()
  p.get_by_text('Kørslen er gemt.').wait_for()
  assert calls['offer_event_ride']['p_departure']=='2027-01-02T07:30:00.000Z'
  p.get_by_text('← Tilbage til aktivitet').click()
  p.get_by_text('Dokumenter',exact=True).click()
  p.get_by_text('Ingen dokumenter endnu.').wait_for()
  assert p.get_by_text('Tilføj PDF').count()==int(width==1280)
  if width==1280:
   p.get_by_text('Tilføj PDF').click()
   p.fill('[name=title]','Prøve')
   for contents,msg in [(b'not a PDF','Vælg en PDF'),(b'%PDF-test','Dokumentet er uploadet.')]:
    p.set_input_files('[name=file]',dict(name='test.pdf',mimeType='application/pdf',buffer=contents))
    p.get_by_text('Upload dokument').click()
    p.get_by_text(msg,exact=False).wait_for()
   assert calls['register_event_document']['p_visibility']=='participants'
  p.get_by_text('← Tilbage til aktivitet').click()
  if width==1280:
   p.get_by_text('Bestillingsoversigt',exact=True).click()
   p.get_by_text('Ida',exact=True).click()
   p.select_option('[name=choice]','yes')
   p.get_by_text('Gem svar').click()
   p.get_by_text('Overnatning opdateret.').wait_for()
   assert calls['set_overnight_override']['p_response']=='yes'
   p.get_by_text('← Tilbage til aktivitet').click()
  for name in ['Tilmelding','Praktisk information']:
   p.get_by_text(name,exact=True).click()
   f=p.frame_locator('iframe')
   f.locator('h1').first.wait_for()
   assert not f.locator('.site-header').is_visible()
   p.get_by_text('← Tilbage til aktivitet').click()
  p.click('header button')
  p.wait_for_selector('form')
  p.get_by_text('Glemt adgangskode?').click()
  p.fill('[type=email]','demo@example.org')
  p.get_by_text('Send nulstillingslink').click()
  p.get_by_text('Hvis kontoen findes',exact=False).wait_for()
  assert not errors,errors
  print(width,'ok')

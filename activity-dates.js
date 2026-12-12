export const DANISH_ZONE = 'Europe/Copenhagen';
const dateKeyFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: DANISH_ZONE, year:'numeric', month:'2-digit', day:'2-digit'
});
const clockFormat = new Intl.DateTimeFormat('da-DK', {
  timeZone: DANISH_ZONE, hour:'2-digit', minute:'2-digit', hourCycle:'h23'
});
const dayLabelFormat = new Intl.DateTimeFormat('da-DK', {
  timeZone:'UTC', weekday:'long', day:'numeric', month:'long'
});

export const activityDateKey = instant => dateKeyFormat.format(new Date(instant));
export const activityDayLabel = day => dayLabelFormat.format(new Date(day+'T12:00:00Z'));

export function activityDates({starts_at,ends_at}) {
  const first = activityDateKey(starts_at);
  const last = activityDateKey(ends_at);
  const result = [];
  for (const date = new Date(first+'T00:00:00Z'); date.toISOString().slice(0,10) <= last; date.setUTCDate(date.getUTCDate()+1)) {
    result.push(date.toISOString().slice(0,10));
  }
  return result;
}

export function activityDateOptions(activity) {
  return activityDates(activity).map(day => [day,activityDayLabel(day)]);
}

export function fillActivityDateSelect(select, activity, value = '', prompt = 'Vælg dato') {
  select.replaceChildren(new Option(prompt,''), ...activityDateOptions(activity).map(([key,label]) => new Option(label,key)));
  select.value = value;
  if (select.selectedIndex === -1) select.value = '';
}

export function use24HourInput(input) {
  input.type = 'text';
  input.pattern = '([01][0-9]|2[0-3]):[0-5][0-9]';
  input.placeholder = 'HH:mm';
  input.maxLength = 5;
  input.title = 'Klokkeslæt i 24-timersformat, f.eks. 14:30';
  return input;
}

export function localTravelInstant(date,time,zone = DANISH_ZONE) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time)) return null;
  const wallTime = Date.parse(date+'T'+time+':00Z');
  if (!Number.isFinite(wallTime)) return null;
  const formatter = new Intl.DateTimeFormat('sv-SE',{
    timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  });
  const wallAt = instant => Date.parse(formatter.format(instant).replace(' ','T')+':00Z');
  const candidates = [-1,0,1].map(day => {
    const sample = wallTime + day*86400000;
    return wallTime - (wallAt(sample)-sample);
  }).filter(candidate => wallAt(candidate)===wallTime);
  // Match PostgreSQL's later occurrence for an ambiguous autumn wall time.
  return candidates.length ? Math.max(...candidates) : null;
}

export function setActivityDateTime(dateSelect,timeInput,activity,value) {
  fillActivityDateSelect(dateSelect,activity,value ? activityDateKey(value) : '');
  timeInput.value = value ? clockFormat.format(new Date(value)).replace('.',':') : '';
}

export function readDateTime(dateInput,timeInput) {
  if (!dateInput.value && !timeInput.value) return null;
  const time = localTravelInstant(dateInput.value,timeInput.value);
  if (time === null) throw Error('Vælg en dato og angiv en gyldig tid i dansk tid (HH:mm).');
  return new Date(time).toISOString();
}

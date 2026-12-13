const options = {dateStyle:'long',timeZone:'Europe/Copenhagen'};
const day = new Intl.DateTimeFormat('da-DK',options);
const timestamp = new Intl.DateTimeFormat('da-DK',{...options,timeStyle:'short',hourCycle:'h23'});

function format(formatter,value) {
  if (!value) return '–';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '–' : formatter.format(date);
}

export const formatDate = value => format(day,value);
export const formatDateTime = value => format(timestamp,value);

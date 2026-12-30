const chileDateTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Santiago',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function toChileFormParts(value: string) {
  const parts = Object.fromEntries(
    chileDateTime
      .formatToParts(new Date(value))
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value]),
  )

  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  }
}

export function fromChileFormParts(date:string,time:string){
  const [year,month,day]=date.split('-').map(Number)
  const [hour,minute]=time.split(':').map(Number)
  const desired=Date.UTC(year,month-1,day,hour,minute)
  let candidate=desired
  for(let attempt=0;attempt<2;attempt++){
    const shown=toChileFormParts(new Date(candidate).toISOString())
    const [shownYear,shownMonth,shownDay]=shown.date.split('-').map(Number)
    const [shownHour,shownMinute]=shown.time.split(':').map(Number)
    candidate+=desired-Date.UTC(shownYear,shownMonth-1,shownDay,shownHour,shownMinute)
  }
  return new Date(candidate).toISOString()
}

export function validTime24(value: string) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
}

const stamp = new Intl.DateTimeFormat("es-CL", {
  timeZone: "America/Santiago",
  dateStyle: "short",
  timeStyle: "short",
  hourCycle: "h23",
})

export function chileStamp(value?: string | null) {
  const instant = value ? Date.parse(value) : NaN
  return Number.isFinite(instant) ? stamp.format(instant) : "Sin fecha"
}

export function overdueLabel(value: string) {
  const today = toChileFormParts(new Date().toISOString()).date;
  const due = toChileFormParts(value).date;
  const days = (Date.parse(today) - Date.parse(due)) / 86400000;
  if (days <= 0) return "Vencida hoy";
  return days === 1 ? "Vencida hace 1 día" : `Vencida hace ${days} días`;
}

import type { Season, SeasonChoice } from '../data/seasons'

const amsterdamMonth = new Intl.DateTimeFormat('en', {
  month: 'numeric',
  timeZone: 'Europe/Amsterdam',
})

/** Season in Amsterdam, counted in whole months as the Dutch weather service does. */
export function seasonAt(date: Date): Season {
  const month = Number(amsterdamMonth.format(date))
  if (month >= 3 && month <= 5) return 'spring'
  if (month >= 6 && month <= 8) return 'summer'
  if (month >= 9 && month <= 11) return 'autumn'
  return 'winter'
}

/** The season to draw for a choice made in the interface. */
export function resolveSeason(choice: SeasonChoice): Season {
  return choice === 'live' ? seasonAt(new Date()) : choice
}

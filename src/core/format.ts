/** Форматирует копейки в рубли для логов и UI: 334,00 ₽ / 333,34 ₽. */
export function formatKopecks(kopecks: number): string {
  const sign = kopecks < 0 ? '−' : ''
  const abs = Math.abs(Math.trunc(kopecks))
  const rubles = Math.floor(abs / 100)
  const rest = abs % 100
  const rubText = String(rubles).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  if (rest === 0) return `${sign}${rubText} ₽`
  return `${sign}${rubText},${String(rest).padStart(2, '0')} ₽`
}

export function formatKopecksExact(kopecks: number): string {
  const sign = kopecks < 0 ? '−' : ''
  const abs = Math.abs(Math.trunc(kopecks))
  const rubles = Math.floor(abs / 100)
  const rest = abs % 100
  const rubText = String(rubles).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return `${sign}${rubText},${String(rest).padStart(2, '0')} ₽`
}

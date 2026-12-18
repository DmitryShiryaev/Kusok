export const PALETTE: string[] = [
  '#a8322d',
  '#28619e',
  '#266e3f',
  '#7a3f9e',
  '#a35515',
  '#166e74',
  '#9a325d',
  '#4655a3',
  '#685b1a',
  '#336a51',
  '#85492b',
  '#40538a',
  '#a83f4d',
  '#356d8a',
  '#4c6a22',
  '#6b418a',
  '#9a5a30',
  '#286c5f',
  '#8b3a69',
  '#426034',
  '#774c7c',
  '#28527a',
  '#904d23',
  '#4a6775',
  '#853131',
  '#326086',
  '#4b6a24',
  '#6a4060',
  '#855b31',
  '#316969',
]

export function colorForIndex(index: number): string {
  return PALETTE[index % PALETTE.length] ?? '#555555'
}

export function rgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  const value = Number.parseInt(clean, 16)
  if (clean.length !== 6 || Number.isNaN(value)) {
    return `rgba(80, 80, 80, ${alpha})`
  }
  const r = (value >> 16) & 255
  const g = (value >> 8) & 255
  const b = value & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

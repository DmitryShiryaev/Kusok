export const PALETTE: string[] = [
  '#b83a34',
  '#2f6fb3',
  '#2e8049',
  '#8a4bb0',
  '#b8621b',
  '#1b7f86',
  '#b03a6a',
  '#5363b8',
  '#7a6a1f',
  '#3c7a5e',
  '#9c5633',
  '#4a5f9e',
  '#c04a5a',
  '#3f7f9e',
  '#5a7a2a',
  '#7d4e9e',
  '#b06a3a',
  '#2f7d6e',
  '#a1457b',
  '#4e6b3a',
  '#8a5a8f',
  '#2f5f8a',
  '#a85a2a',
  '#5a7a8a',
  '#9a3a3a',
  '#3a6e9a',
  '#6a8a3a',
  '#7a4a6a',
  '#9a6a3a',
  '#3a7a7a',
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

import confetti from 'canvas-confetti'

export function celebrate(colors?: string[]) {
  const palette = colors?.length ? colors : ['#8b5cf6', '#ec4899', '#f59e0b', '#22c55e']
  const fire = (ratio: number, opts: confetti.Options) =>
    confetti({ origin: { y: 0.7 }, colors: palette, particleCount: Math.floor(220 * ratio), ...opts })
  fire(0.25, { spread: 26, startVelocity: 55 })
  fire(0.2, { spread: 60 })
  fire(0.35, { spread: 100, decay: 0.91, scalar: 0.8 })
  fire(0.1, { spread: 120, startVelocity: 25, decay: 0.92, scalar: 1.2 })
  fire(0.1, { spread: 120, startVelocity: 45 })
}

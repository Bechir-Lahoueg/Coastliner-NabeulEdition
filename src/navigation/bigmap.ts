import type { GeoIndex, Route } from '../geo/data.ts'
import type { ShoreField } from '../water/shore.ts'

// Full-screen chart opened from the minimap or with M (features.md §8.5):
// the whole data box from the shore field, both legs, the landmarks with
// their names and the boat. Clicking a leg selects it as the destination.
export class BigMap {
  readonly root: HTMLDivElement
  private readonly canvas: HTMLCanvasElement
  private readonly index: GeoIndex
  private readonly route: Route
  private readonly land: HTMLCanvasElement
  private readonly shore: ShoreField
  private legHit: { key: string; points: [number, number][] }[] = []
  private boat = { x: 0, z: 0, heading: 0 }
  private current: string | null = null
  onSelectLeg: ((name: string) => void) | null = null

  constructor(index: GeoIndex, route: Route, shore: ShoreField, land: HTMLCanvasElement) {
    this.index = index
    this.route = route
    this.shore = shore
    this.land = land
    this.root = document.createElement('div')
    this.root.id = 'bigmap'
    this.root.hidden = true
    this.root.innerHTML = '<canvas></canvas><div class="hint">Click a route to set the destination · M or Esc closes</div>'
    this.canvas = this.root.querySelector('canvas')!
    document.body.append(this.root)
    this.canvas.addEventListener('click', (e) => this.click(e))
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close()
    })
  }

  get open() {
    return !this.root.hidden
  }

  show(x: number, z: number, heading: number, currentLeg: string | null) {
    this.boat = { x, z, heading }
    this.current = currentLeg
    this.root.hidden = false
    this.draw()
  }

  close() {
    this.root.hidden = true
  }

  toggle(x: number, z: number, heading: number, currentLeg: string | null) {
    if (this.open) this.close()
    else this.show(x, z, heading, currentLeg)
  }

  refresh(x: number, z: number, heading: number, currentLeg: string | null) {
    if (!this.open) return
    this.boat = { x, z, heading }
    this.current = currentLeg
    this.draw()
  }

  private draw() {
    const dpr = Math.min(2, devicePixelRatio || 1)
    const W = innerWidth,
      H = innerHeight
    this.canvas.width = Math.round(W * dpr)
    this.canvas.height = Math.round(H * dpr)
    this.canvas.style.width = `${W}px`
    this.canvas.style.height = `${H}px`
    const ctx = this.canvas.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const m = this.shore.shore.meta
    const mw = m.nx * m.step,
      mh = m.nz * m.step
    const pad = 36
    const scale = Math.min((W - 2 * pad) / mw, (H - 2 * pad) / mh)
    const ox = (W - mw * scale) / 2 - m.x0 * scale,
      oz = (H - mh * scale) / 2 - m.z0 * scale
    const sx = (wx: number) => ox + wx * scale,
      sz = (wz: number) => oz + wz * scale
    ctx.fillStyle = '#0b1b2b'
    ctx.fillRect(0, 0, W, H)
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(this.land, sx(m.x0), sz(m.z0), mw * scale, mh * scale)
    // Legs.
    this.legHit = []
    for (const [name, points] of Object.entries(this.route.legs)) {
      ctx.beginPath()
      points.forEach(([a, b], i) => (i ? ctx.lineTo(sx(a), sz(b)) : ctx.moveTo(sx(a), sz(b))))
      const active = name === this.current
      ctx.strokeStyle = active ? '#ffd24a' : '#ffffffa0'
      ctx.lineWidth = active ? 3 : 1.5
      ctx.stroke()
      const end = points[points.length - 1]
      ctx.beginPath()
      ctx.arc(sx(end[0]), sz(end[1]), 6, 0, Math.PI * 2)
      ctx.fillStyle = active ? '#ffd24a' : '#ffffff'
      ctx.fill()
      this.legHit.push({ key: name, points: points.map(([a, b]) => [sx(a), sz(b)]) })
    }
    // Landmarks.
    ctx.font = '13px system-ui, sans-serif'
    ctx.textAlign = 'left'
    // Labels stack downward when landmarks sit on top of each other.
    const placed: [number, number][] = []
    for (const lm of Object.values(this.index.landmarks)) {
      const x = sx(lm.x),
        z = sz(lm.z)
      ctx.beginPath()
      ctx.arc(x, z, 3, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      let ly = z + 4
      for (let guard = 0; guard < 6; guard++) {
        if (!placed.some(([px, py]) => Math.abs(px - x) < 120 && Math.abs(py - ly) < 14)) break
        ly += 15
      }
      placed.push([x, ly])
      ctx.fillStyle = '#000000a0'
      ctx.fillText(lm.name, x + 7, ly + 1)
      ctx.fillStyle = '#ffffff'
      ctx.fillText(lm.name, x + 6, ly)
    }
    // Boat.
    ctx.save()
    ctx.translate(sx(this.boat.x), sz(this.boat.z))
    ctx.rotate(this.boat.heading)
    ctx.beginPath()
    ctx.moveTo(0, -11)
    ctx.lineTo(7, 9)
    ctx.lineTo(-7, 9)
    ctx.closePath()
    ctx.fillStyle = '#ff4a3a'
    ctx.fill()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.restore()
    // Scale bar (5 km) and north.
    const bar = 5000 * scale
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(pad, H - pad, bar, 3)
    ctx.fillText('5 km', pad, H - pad - 6)
    ctx.font = 'bold 16px system-ui, sans-serif'
    ctx.fillText('N ↑', W - pad - 30, pad + 8)
  }

  private click(e: MouseEvent) {
    const rect = this.canvas.getBoundingClientRect()
    const x = e.clientX - rect.left,
      y = e.clientY - rect.top
    let best: string | null = null,
      bd = 14
    for (const leg of this.legHit) {
      for (let i = 0; i < leg.points.length - 1; i++) {
        const d = segmentDistance(x, y, leg.points[i], leg.points[i + 1])
        if (d < bd) {
          bd = d
          best = leg.key
        }
      }
    }
    if (best) {
      this.current = best
      this.onSelectLeg?.(best)
      this.draw()
    }
  }
}

function segmentDistance(px: number, py: number, a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1]
  const l2 = dx * dx + dy * dy || 1
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l2))
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))
}

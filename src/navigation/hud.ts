import type { GeoIndex, Route } from '../geo/data.ts'
import type { ShoreField } from '../water/shore.ts'
import type { Vessel } from '../boat/vessel.ts'
import { degrees, type Navigator } from './navigator.ts'
import { hulls } from '../boat/engine-config.ts'
import type { Blip } from '../traffic/traffic.ts'

// Compass, speed, next waypoint and a minimap drawn from the shore field
// (features.md §8.5). The minimap shows a 6 km window around the boat, north
// up: land in sand, water in blue, the two legs, and the boat as a triangle.
export class Hud {
  private readonly root = document.getElementById('hud')!
  private readonly compass = document.getElementById('hud-compass')!
  private readonly speed = document.getElementById('hud-speed')!
  private readonly next = document.getElementById('hud-next')!
  private readonly place = document.getElementById('hud-place')!
  private readonly auto = document.getElementById('hud-auto')!
  private readonly drive = document.getElementById('hud-drive')!
  private readonly canvas = document.getElementById('minimap') as HTMLCanvasElement
  // The depth sounder (features.md §8.5): shown over water shallower than
  // SOUNDER_SHOW_M, a scrolling trace of the bottom under the keel.
  private readonly sounder = document.getElementById('sounder') as HTMLCanvasElement
  private readonly trace: number[] = []
  private lastTrace = -1
  readonly map: HTMLCanvasElement // land / shallow / deep image of the shore grid
  onMapClick: (() => void) | null = null
  private readonly route: Route
  private readonly shore: ShoreField
  private readonly size = 160
  private readonly window = 6000 // metres across the minimap
  private last = -1
  // The same breakpoint as the compact HUD in index.html.
  private readonly compact = matchMedia('(max-width: 640px), (max-height: 500px)')

  constructor(index: GeoIndex, route: Route, shore: ShoreField) {
    this.route = route
    this.shore = shore
    // Pre-render the land mask once at the shore grid resolution.
    const { nx, nz } = shore.shore.meta
    this.map = document.createElement('canvas')
    this.map.width = nx
    this.map.height = nz
    const ctx = this.map.getContext('2d')!
    const image = ctx.createImageData(nx, nz)
    const d = shore.shore.data
    const { x0, z0, step } = shore.shore.meta
    for (let k = 0; k < nx * nz; k++) {
      const land = d[k] <= 0
      const shallow = !land && shore.depthAt(x0 + (k % nx) * step, z0 + Math.floor(k / nx) * step) < 5
      image.data[k * 4] = land ? 208 : shallow ? 70 : 36
      image.data[k * 4 + 1] = land ? 188 : shallow ? 130 : 84
      image.data[k * 4 + 2] = land ? 150 : shallow ? 160 : 132
      image.data[k * 4 + 3] = 255
    }
    ctx.putImageData(image, 0, 0)
    void index
    this.root.hidden = false
    this.canvas.title = 'Open the chart (M)'
    this.canvas.addEventListener('click', () => this.onMapClick?.())
    this.canvas.addEventListener('keydown', (event) => {
      if (event.code !== 'Enter' && event.code !== 'Space') return
      event.preventDefault()
      event.stopPropagation()
      this.onMapClick?.()
    })
  }

  update(vessel: Vessel, nav: Navigator | null, time: number, blips: Blip[] = []) {
    if (time - this.last < 0.12) return
    this.last = time
    const h = degrees(vessel.heading)
    this.compass.textContent = `${String(h).padStart(3, '0')}° ${cardinal(h)}`
    const knots = vessel.speed * 1.9438 // world metres per second
    this.speed.textContent = knots > 100 ? `${Math.round(knots)} kn · ${Math.round(knots * 1.852)} km/h` : `${Math.max(0, knots).toFixed(1)} kn`
    // Drivetrain overlay (features.md §8).
    const l = vessel.launch
    const launch = l.phase === 'idle' ? (l.charge < 1 ? `charge ${Math.round(l.charge * 100)}%` : 'ready') : l.phase
    this.drive.textContent = this.compact.matches
      ? // A phone has room for what decides the trip, not the whole drivetrain.
        `fuel ${Math.round(vessel.fuelL)} L · hull ${Math.round(vessel.damage * 100)}% · heat ${Math.round(vessel.heat.heat * 100)}%${vessel.heat.overheated ? ' HOT' : ''}`
      : `${knots.toFixed(1)} kn · plane ${vessel.plane.toFixed(2)} · launch ${launch} · heat ${Math.round(vessel.heat.heat * 100)}%${vessel.heat.overheated ? ' HOT' : ''} · fuel ${Math.round(vessel.fuelL)} L · hull ${Math.round(vessel.damage * 100)}% · sea ${vessel.waveHeightM.toFixed(1)} m\n${vessel.stage.setupName} · ${vessel.rpm.toFixed(0)} rpm`
    const { x, z } = vessel.position
    if (nav) {
      const d = nav.distance(x, z)
      const b = degrees(nav.bearing(x, z))
      const total = nav.remaining(x, z)
      this.next.textContent = nav.arrived && d < 60
        ? `Arrived: ${nav.leg.name.split('→')[1]?.trim() ?? nav.leg.name}`
        : `${this.compact.matches ? 'WP' : 'Waypoint'} ${nav.next + 1}/${nav.leg.points.length} · ${fmt(d)} · ${String(b).padStart(3, '0')}° · ${fmt(total)} to go`
      const near = nav.nearest(x, z)
      this.place.textContent = `${near.name} · ${fmt(near.distance)}`
      this.auto.hidden = !nav.autopilot
    }
    this.drawMap(x, z, vessel.heading, nav, blips)
    this.drawSounder(vessel, time)
  }

  // Water under the hull and the way to the beach, while the water is shallow.
  private drawSounder(vessel: Vessel, time: number) {
    const { x, z } = vessel.position
    const depth = this.shore.depthAt(x, z)
    const toShore = this.shore.shore.sample(x, z)
    const show = toShore > 0 && depth < SOUNDER_SHOW_M
    if (!show) {
      if (!this.sounder.hidden) {
        this.sounder.hidden = true
        this.trace.length = 0
      }
      return
    }
    this.sounder.hidden = false
    if (time - this.lastTrace > 0.25) {
      this.lastTrace = time
      this.trace.push(depth)
      if (this.trace.length > TRACE_LENGTH) this.trace.shift()
    }
    const W = 160,
      H = 64
    const ctx = sharp(this.sounder, W, H)
    if (!ctx) return
    ctx.clearRect(0, 0, W, H)
    // Scale: the surface at the top, SOUNDER_SHOW_M at the bottom.
    const top = 14
    const yOf = (d: number) => top + ((H - top - 2) * Math.min(d, SOUNDER_SHOW_M)) / SOUNDER_SHOW_M
    ctx.fillStyle = '#245484'
    ctx.fillRect(0, top, W, H - top)
    // Bottom profile, newest sample at the right, under the keel.
    ctx.beginPath()
    ctx.moveTo(W, H)
    const n = this.trace.length
    for (let i = 0; i < n; i++) {
      const px = W - ((n - 1 - i) * W) / (TRACE_LENGTH - 1)
      ctx.lineTo(px, yOf(this.trace[i]))
    }
    ctx.lineTo(W - ((n - 1) * W) / (TRACE_LENGTH - 1), H)
    ctx.closePath()
    ctx.fillStyle = '#c9b48a'
    ctx.fill()
    // The keel line.
    const draft = hulls[vessel.stage.hull].draftM
    ctx.strokeStyle = '#ffffffb0'
    ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.moveTo(0, yOf(draft))
    ctx.lineTo(W, yOf(draft))
    ctx.stroke()
    ctx.setLineDash([])
    // Readout: water under the keel and the distance to the beach.
    const under = depth - draft
    ctx.fillStyle = under < 0.5 ? '#ff6a4a' : '#ffffff'
    ctx.font = '600 11px system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(under <= 0 ? 'AGROUND' : `${under.toFixed(1)} m under keel`, 6, 11)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#ffffffc0'
    ctx.fillText(`beach ${fmt(toShore)}`, W - 6, 11)
  }

  private drawMap(x: number, z: number, heading: number, nav: Navigator | null, blips: Blip[]) {
    const S = this.size
    const ctx = sharp(this.canvas, S, S)
    if (!ctx) return
    const m = this.shore.shore.meta
    const scale = S / this.window // px per metre
    ctx.clearRect(0, 0, S, S)
    ctx.save()
    ctx.beginPath()
    ctx.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2)
    ctx.clip()
    ctx.fillStyle = '#245484'
    ctx.fillRect(0, 0, S, S)
    // Source rectangle in map pixels for the window around the boat.
    const px = this.map.width / (m.nx * m.step)
    const sx = (x - this.window / 2 - m.x0) * px,
      sz = (z - this.window / 2 - m.z0) * px
    const sw = this.window * px
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(this.map, sx, sz, sw, sw, 0, 0, S, S)
    // Route legs.
    const toScreen = (wx: number, wz: number) => [S / 2 + (wx - x) * scale, S / 2 + (wz - z) * scale]
    for (const [name, points] of Object.entries(this.route.legs)) {
      ctx.beginPath()
      for (let i = 0; i < points.length; i++) {
        const [a, b] = toScreen(points[i][0], points[i][1])
        if (i === 0) ctx.moveTo(a, b)
        else ctx.lineTo(a, b)
      }
      ctx.strokeStyle = nav && nav.leg.name === name ? '#ffd24a' : '#ffffff80'
      ctx.lineWidth = nav && nav.leg.name === name ? 2 : 1
      ctx.stroke()
    }
    if (nav) {
      const [tx, tz] = toScreen(nav.target[0], nav.target[1])
      ctx.beginPath()
      ctx.arc(tx, tz, 3.5, 0, Math.PI * 2)
      ctx.fillStyle = '#ffd24a'
      ctx.fill()
    }
    // Other ships: a dot in the kind's colour, a short line for the heading.
    for (const b of blips) {
      const [bx, bz] = toScreen(b.x, b.z)
      if (bx < -4 || bz < -4 || bx > S + 4 || bz > S + 4) continue
      const r = b.big ? 3 : 2
      ctx.beginPath()
      ctx.arc(bx, bz, r, 0, Math.PI * 2)
      ctx.fillStyle = b.colour
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(bx, bz)
      ctx.lineTo(bx + Math.sin(b.heading) * (r + 3), bz - Math.cos(b.heading) * (r + 3))
      ctx.strokeStyle = b.colour
      ctx.lineWidth = 1
      ctx.stroke()
    }
    // Boat.
    ctx.translate(S / 2, S / 2)
    ctx.rotate(heading)
    ctx.beginPath()
    ctx.moveTo(0, -7)
    ctx.lineTo(4.5, 6)
    ctx.lineTo(-4.5, 6)
    ctx.closePath()
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.restore()
    ctx.beginPath()
    ctx.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2)
    ctx.strokeStyle = '#bddfff60'
    ctx.lineWidth = 1.5
    ctx.stroke()
    // North mark.
    ctx.fillStyle = '#ffffffc0'
    ctx.font = this.compact.matches ? '600 15px system-ui, sans-serif' : '10px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('N', S / 2, this.compact.matches ? 16 : 11)
  }
}

const SOUNDER_SHOW_M = 12 // the sounder appears in water shallower than this
const TRACE_LENGTH = 80 // samples across the trace (one every 0.25 s)

// Draw in CSS-sized units on a canvas with the pixels of the screen.
function sharp(canvas: HTMLCanvasElement, width: number, height: number) {
  const ratio = Math.min(2, devicePixelRatio || 1)
  const w = Math.round(width * ratio),
    h = Math.round(height * ratio)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d')
  ctx?.setTransform(ratio, 0, 0, ratio, 0, 0)
  return ctx
}

function fmt(metres: number) {
  return metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres)} m`
}

function cardinal(deg: number) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  return names[Math.round(deg / 45) % 8]
}

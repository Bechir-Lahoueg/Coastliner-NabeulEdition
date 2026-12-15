import type { GeoIndex, Route } from '../geo/data.ts'
import type { ShoreField } from '../water/shore.ts'
import type { Vessel } from '../boat/vessel.ts'
import { degrees, type Navigator } from './navigator.ts'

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
  readonly map: HTMLCanvasElement // land / shallow / deep image of the shore grid
  onMapClick: (() => void) | null = null
  private readonly route: Route
  private readonly shore: ShoreField
  private readonly size = 160
  private readonly window = 6000 // metres across the minimap
  private last = -1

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
    for (let k = 0; k < nx * nz; k++) {
      const land = d[k] <= 0
      const shallow = !land && shore.depth.data[k] * shore.depth.meta.scale < 5
      image.data[k * 4] = land ? 208 : shallow ? 70 : 36
      image.data[k * 4 + 1] = land ? 188 : shallow ? 130 : 84
      image.data[k * 4 + 2] = land ? 150 : shallow ? 160 : 132
      image.data[k * 4 + 3] = 255
    }
    ctx.putImageData(image, 0, 0)
    void index
    this.root.hidden = false
    this.canvas.style.cursor = 'pointer'
    this.canvas.title = 'Open the chart (M)'
    this.canvas.addEventListener('click', () => this.onMapClick?.())
  }

  update(vessel: Vessel, nav: Navigator | null, time: number) {
    if (time - this.last < 0.12) return
    this.last = time
    const h = degrees(vessel.heading)
    this.compass.textContent = `${String(h).padStart(3, '0')}° ${cardinal(h)}`
    const knots = vessel.speed * 1.9438 // world metres per second
    this.speed.textContent = `${Math.max(0, knots).toFixed(1)} kn`
    // Drivetrain overlay (features.md §8).
    const l = vessel.launch
    const launch = l.phase === 'idle' ? (l.charge < 1 ? `charge ${Math.round(l.charge * 100)}%` : 'ready') : l.phase
    this.drive.textContent =
      `${knots.toFixed(1)} kn · plane ${vessel.plane.toFixed(2)} · launch ${launch} · heat ${Math.round(vessel.heat.heat * 100)}%${vessel.heat.overheated ? ' HOT' : ''} · fuel ${Math.round(vessel.fuelL)} L · hull ${Math.round(vessel.damage * 100)}% · sea ${vessel.waveHeightM.toFixed(1)} m\n${vessel.stage.setupName} · ${vessel.rpm.toFixed(0)} rpm`
    const { x, z } = vessel.position
    if (nav) {
      const d = nav.distance(x, z)
      const b = degrees(nav.bearing(x, z))
      const total = nav.remaining(x, z)
      this.next.textContent = nav.arrived && d < 60
        ? `Arrived: ${nav.leg.name.split('→')[1]?.trim() ?? nav.leg.name}`
        : `Waypoint ${nav.next + 1}/${nav.leg.points.length} · ${fmt(d)} · ${String(b).padStart(3, '0')}° · ${fmt(total)} to go`
      const near = nav.nearest(x, z)
      this.place.textContent = `${near.name} · ${fmt(near.distance)}`
      this.auto.hidden = !nav.autopilot
    }
    this.drawMap(x, z, vessel.heading, nav)
  }

  private drawMap(x: number, z: number, heading: number, nav: Navigator | null) {
    const ctx = this.canvas.getContext('2d')
    if (!ctx) return
    const S = this.size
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
    ctx.font = '10px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('N', S / 2, 11)
  }
}

function fmt(metres: number) {
  return metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres)} m`
}

function cardinal(deg: number) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  return names[Math.round(deg / 45) % 8]
}

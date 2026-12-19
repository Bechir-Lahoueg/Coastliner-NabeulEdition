import { Field, type GeoIndex, type Route } from '../geo/data.ts'
import type { ShoreField } from '../water/shore.ts'
import { ChartView, placeLabels, type Box, type Insets, type Rect } from './chartview.ts'

// Full-screen chart opened from the minimap or with M (features.md §8.5):
// the whole data box from the shore field, both legs, the landmarks with
// their names and the boat. Drag to move, pinch or scroll to zoom. A leg is
// chosen as the destination on the chart or with the buttons under it.

// Names drawn first when there is no room for all of them.
const PRIORITY = ['nabeul', 'hammamet', 'beni_khiar_port', 'la_rotonde', 'tazarka', 'kasbah', 'maamoura', 'neapolis']
const TAP_PX = 8 // a finger that moves less than this is a tap
const DOUBLE_TAP_MS = 300

export class BigMap {
  readonly root: HTMLDivElement
  private readonly canvas: HTMLCanvasElement
  private readonly scaleBar: HTMLElement
  private readonly controls: HTMLElement[]
  private readonly routeButtons = new Map<string, HTMLButtonElement>()
  private readonly index: GeoIndex
  private readonly route: Route
  private readonly land: HTMLCanvasElement
  private readonly shore: ShoreField
  private readonly view: ChartView
  private surroundings: HTMLCanvasElement | null = null
  private surroundingsAsked = false
  private legHit: { key: string; points: [number, number][] }[] = []
  private boat = { x: 0, z: 0, heading: 0 }
  private current: string | null = null
  private readonly pointers = new Map<number, { x: number; y: number }>()
  private travelled = 0 // px moved since the first finger went down
  private pinched = false
  private lastTap = { time: -Infinity, x: 0, y: 0 }
  private moved = false // the player has panned or zoomed since opening
  private frame = 0
  onSelectLeg: ((name: string) => void) | null = null

  constructor(index: GeoIndex, route: Route, shore: ShoreField, land: HTMLCanvasElement) {
    this.index = index
    this.route = route
    this.shore = shore
    this.land = land
    // The outermost cells of the wide grid are its skirt, not real ground.
    const [x0, z0, x1, z1] = gridBox(index.outer)
    const skirt = 3 * index.outer.step
    this.view = new ChartView(gridBox(shore.shore.meta), [x0 + skirt, z0 + skirt, x1 - skirt, z1 - skirt])
    this.root = document.createElement('div')
    this.root.id = 'bigmap'
    this.root.hidden = true
    this.root.setAttribute('role', 'dialog')
    this.root.setAttribute('aria-label', 'Chart')
    this.root.innerHTML = `
      <canvas></canvas>
      <div class="legend"><b>N ↑</b><span></span></div>
      <button type="button" class="close" aria-label="Close the chart">${icon('M5 5l14 14M19 5L5 19')}</button>
      <div class="tools">
        <button type="button" aria-label="Zoom in">${icon('M5 12h14M12 5v14')}</button>
        <button type="button" aria-label="Zoom out">${icon('M5 12h14')}</button>
        <button type="button" aria-label="Centre on the boat">${icon('M12 2v4M12 18v4M2 12h4M18 12h4M12 6a6 6 0 1 0 0 12a6 6 0 1 0 0-12')}</button>
      </div>
      <div class="routes" role="group" aria-label="Destination"></div>`
    this.canvas = this.root.querySelector('canvas')!
    this.scaleBar = this.root.querySelector('.legend span')!
    const routes = this.root.querySelector<HTMLElement>('.routes')!
    for (const [name, points] of Object.entries(route.legs)) {
      const button = document.createElement('button')
      button.type = 'button'
      const km = document.createElement('small')
      km.textContent = `${Math.round(length(points) / 1000)} km`
      button.append(name.split('→')[1]?.trim() ?? name, km)
      button.addEventListener('click', () => {
        this.select(name)
        this.showRoute()
      })
      this.routeButtons.set(name, button)
      routes.append(button)
    }
    document.body.append(this.root)
    this.controls = [...this.root.querySelectorAll<HTMLElement>('.legend, .close, .tools, .routes')]

    const [closer, farther, locate] = this.root.querySelectorAll<HTMLButtonElement>('.tools button')
    closer.addEventListener('click', () => this.zoom(innerWidth / 2, innerHeight / 2, 1.6))
    farther.addEventListener('click', () => this.zoom(innerWidth / 2, innerHeight / 2, 1 / 1.6))
    locate.addEventListener('click', () => {
      this.moved = true
      this.view.centre(this.boat.x, this.boat.z, Math.max(this.view.scale, 0.05))
      this.redraw()
    })
    this.root.querySelector('.close')!.addEventListener('click', () => this.close())
    // Space and Enter press the focused button instead of pausing the game.
    this.root.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'Enter') e.stopPropagation()
    })
    this.canvas.addEventListener('pointerdown', (e) => this.down(e))
    this.canvas.addEventListener('pointermove', (e) => this.move(e))
    this.canvas.addEventListener('pointerup', (e) => this.up(e))
    const cancel = (e: PointerEvent) => {
      // A cancelled finger must not leave the others able to finish as a tap.
      if (this.pointers.delete(e.pointerId)) this.travelled = Infinity
    }
    this.canvas.addEventListener('pointercancel', cancel)
    this.canvas.addEventListener('lostpointercapture', cancel)
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        this.zoom(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)))
      },
      { passive: false },
    )
    window.addEventListener('resize', () => {
      if (!this.open) return
      // Turning the phone frames the route again unless the player moved it.
      if (this.moved) this.view.resize(innerWidth, innerHeight)
      else this.frameView()
      this.redraw()
    })
  }

  get open() {
    return !this.root.hidden
  }

  show(x: number, z: number, heading: number, currentLeg: string | null) {
    this.boat = { x, z, heading }
    this.root.hidden = false
    this.pointers.clear()
    this.mark(currentLeg)
    this.loadSurroundings()
    this.moved = false
    this.frameView()
    this.draw()
  }

  close() {
    this.root.hidden = true
    this.pointers.clear()
    // Give the keyboard back to the helm.
    document.querySelector('canvas')?.focus({ preventScroll: true })
  }

  toggle(x: number, z: number, heading: number, currentLeg: string | null) {
    if (this.open) this.close()
    else this.show(x, z, heading, currentLeg)
  }

  refresh(x: number, z: number, heading: number, currentLeg: string | null) {
    if (!this.open) return
    this.boat = { x, z, heading }
    this.mark(currentLeg)
    this.redraw()
  }

  // The land beyond the detailed chart, so a tall or wide screen is filled.
  // Fetched the first time the chart opens; the far terrain has it cached.
  private loadSurroundings() {
    if (this.surroundingsAsked) return
    this.surroundingsAsked = true
    Field.load(this.index.outer)
      .then(({ meta, data }) => {
        const image = new ImageData(meta.nx, meta.nz)
        for (let k = 0; k < data.length; k++) {
          const land = data[k] > 0
          image.data.set(land ? [208, 188, 150, 255] : [36, 84, 132, 255], k * 4)
        }
        const canvas = document.createElement('canvas')
        canvas.width = meta.nx
        canvas.height = meta.nz
        canvas.getContext('2d')!.putImageData(image, 0, 0)
        this.surroundings = canvas
        if (this.open) this.redraw()
      })
      .catch(() => {
        this.surroundingsAsked = false // try again next time
      })
  }

  private frameView() {
    this.view.resize(innerWidth, innerHeight)
    // A phone opens on the route; there is room for the whole box elsewhere.
    if (innerWidth <= 640 || innerHeight <= 500) this.showRoute()
    else this.view.fit(gridBox(this.shore.shore.meta), this.insets())
  }

  private showRoute() {
    const points = (this.current && this.route.legs[this.current]) || Object.values(this.route.legs)[0]
    const xs = [this.boat.x, ...points.map((p) => p[0])]
    const zs = [this.boat.z, ...points.map((p) => p[1])]
    this.view.fit([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], this.insets())
    this.redraw()
  }

  // The margins taken by the buttons, with room for the route's end marks.
  private insets(): Insets {
    const [legend, close, tools, routes] = this.controls.map((c) => c.getBoundingClientRect())
    const tall = innerHeight > innerWidth
    return {
      top: tall ? close.bottom + 16 : 24,
      right: innerWidth - tools.left + 12,
      bottom: innerHeight - routes.top + 16,
      left: tall ? legend.left + 12 : legend.right + 12,
    }
  }

  private mark(leg: string | null) {
    this.current = leg
    for (const [name, button] of this.routeButtons) button.setAttribute('aria-pressed', String(name === leg))
  }

  private select(leg: string) {
    this.mark(leg)
    this.onSelectLeg?.(leg)
    this.redraw()
  }

  private zoom(x: number, y: number, factor: number) {
    this.moved = true
    this.view.zoom(x, y, factor)
    this.redraw()
  }

  // Many finger events can land in one frame; draw once for all of them.
  private redraw() {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      if (this.open) this.draw()
    })
  }

  private draw() {
    const dpr = Math.min(2, devicePixelRatio || 1)
    const W = innerWidth,
      H = innerHeight
    const pw = Math.round(W * dpr),
      ph = Math.round(H * dpr)
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw
      this.canvas.height = ph
    }
    const ctx = this.canvas.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const { view } = this
    ctx.fillStyle = '#0b1b2b'
    ctx.fillRect(0, 0, W, H)
    ctx.imageSmoothingEnabled = true
    const image = (source: HTMLCanvasElement, [x0, z0, x1, z1]: Box) =>
      ctx.drawImage(source, view.x(x0), view.y(z0), (x1 - x0) * view.scale, (z1 - z0) * view.scale)
    if (this.surroundings) image(this.surroundings, gridBox(this.index.outer))
    image(this.land, gridBox(this.shore.shore.meta))
    // Legs, the chosen one on top.
    this.legHit = []
    const ends: Rect[] = []
    const legs = Object.entries(this.route.legs).sort(([a], [b]) => Number(a === this.current) - Number(b === this.current))
    ctx.lineJoin = ctx.lineCap = 'round'
    for (const [name, points] of legs) {
      const active = name === this.current
      const line = points.map(([a, b]): [number, number] => [view.x(a), view.y(b)])
      ctx.beginPath()
      line.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)))
      ctx.strokeStyle = '#06142370'
      ctx.lineWidth = active ? 7 : 4.5
      ctx.stroke()
      ctx.strokeStyle = active ? '#ffd24a' : '#ffffffd0'
      ctx.lineWidth = active ? 4 : 2
      ctx.stroke()
      const [ex, ey] = line[line.length - 1]
      ctx.beginPath()
      ctx.arc(ex, ey, 7, 0, Math.PI * 2)
      ctx.fillStyle = active ? '#ffd24a' : '#ffffff'
      ctx.fill()
      ctx.strokeStyle = '#061423b0'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ends.push({ x: ex - 8, y: ey - 8, w: 16, h: 16 })
      this.legHit.push({ key: name, points: line })
    }
    // Landmarks.
    const rank = (key: string) => (PRIORITY.indexOf(key) + PRIORITY.length + 1) % (PRIORITY.length + 1)
    ctx.font = '600 13px system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const labels = Object.entries(this.index.landmarks)
      .map(([key, lm]) => ({ key, name: lm.name, x: view.x(lm.x), y: view.y(lm.z), w: ctx.measureText(lm.name).width }))
      .filter((l) => l.x > 0 && l.y > 0 && l.x < W && l.y < H)
      .sort((a, b) => rank(a.key) - rank(b.key))
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#061423b0'
    ctx.lineWidth = 1.5
    for (const l of labels) {
      ctx.beginPath()
      ctx.arc(l.x, l.y, 3.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    const bx = view.x(this.boat.x),
      by = view.y(this.boat.z)
    const controls = this.controls.map((c) => {
      const r = c.getBoundingClientRect()
      return { x: r.left, y: r.top, w: r.width, h: r.height }
    })
    const blocked = [...controls, ...ends, { x: bx - 11, y: by - 11, w: 22, h: 22 }]
    ctx.strokeStyle = '#061423d0'
    ctx.lineWidth = 3.5
    for (const { label, x, y } of placeLabels(labels, 18, blocked, W, H)) {
      ctx.strokeText(label.name, x, y)
      ctx.fillText(label.name, x, y)
    }
    // Boat.
    ctx.save()
    ctx.translate(bx, by)
    ctx.rotate(this.boat.heading)
    ctx.beginPath()
    ctx.moveTo(0, -12)
    ctx.lineTo(8, 10)
    ctx.lineTo(0, 6)
    ctx.lineTo(-8, 10)
    ctx.closePath()
    ctx.fillStyle = '#ff4a3a'
    ctx.fill()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.restore()
    // Scale bar: the longest round distance that fits beside the N mark.
    const metres = [10000, 5000, 2000, 1000, 500, 200].find((d) => d * view.scale <= 90) ?? 200
    this.scaleBar.textContent = metres >= 1000 ? `${metres / 1000} km` : `${metres} m`
    this.scaleBar.style.width = `${metres * view.scale}px`
  }

  private down(e: PointerEvent) {
    if (e.button !== 0 || this.pointers.size === 2) return
    if (!this.pointers.size) {
      this.travelled = 0
      this.pinched = false
    } else this.pinched = true
    this.canvas.setPointerCapture(e.pointerId)
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }

  private move(e: PointerEvent) {
    const p = this.pointers.get(e.pointerId)
    if (!p) return
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    this.travelled += Math.hypot(dx, dy)
    const other = [...this.pointers].find(([id]) => id !== e.pointerId)?.[1]
    if (other) {
      // Each finger's move pans by half and zooms about the point between.
      const before = Math.max(20, Math.hypot(p.x - other.x, p.y - other.y))
      const after = Math.max(20, Math.hypot(e.clientX - other.x, e.clientY - other.y))
      this.view.pan(dx / 2, dy / 2)
      this.zoom((e.clientX + other.x) / 2, (e.clientY + other.y) / 2, after / before)
    } else if (this.travelled > TAP_PX) {
      this.moved = true
      this.view.pan(dx, dy)
      this.redraw()
    }
    p.x = e.clientX
    p.y = e.clientY
  }

  private up(e: PointerEvent) {
    if (!this.pointers.delete(e.pointerId) || this.pointers.size) return
    if (this.pinched || this.travelled > TAP_PX) return
    const { clientX: x, clientY: y, timeStamp: time } = e
    const last = this.lastTap
    if (time - last.time < DOUBLE_TAP_MS && Math.hypot(x - last.x, y - last.y) < 30) {
      this.lastTap = { time: -Infinity, x, y }
      this.zoom(x, y, 2)
      return
    }
    this.lastTap = { time, x, y }
    // A fingertip needs a wider target than a mouse pointer.
    const leg = this.legAt(x, y, e.pointerType === 'mouse' ? 14 : 26)
    if (leg && leg !== this.current) this.select(leg)
  }

  private legAt(x: number, y: number, reach: number) {
    let best: string | null = null
    for (const leg of this.legHit) {
      for (let i = 0; i < leg.points.length - 1; i++) {
        const d = segmentDistance(x, y, leg.points[i], leg.points[i + 1])
        if (d < reach) {
          reach = d
          best = leg.key
        }
      }
    }
    return best
  }
}

function icon(path: string) {
  return `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="${path}"/></svg>`
}

function gridBox(m: { x0: number; z0: number; nx: number; nz: number; step: number }): Box {
  return [m.x0, m.z0, m.x0 + m.nx * m.step, m.z0 + m.nz * m.step]
}

function length(points: [number, number][]) {
  let d = 0
  for (let i = 1; i < points.length; i++) d += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
  return d
}

function segmentDistance(px: number, py: number, a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1]
  const l2 = dx * dx + dy * dy || 1
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l2))
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))
}

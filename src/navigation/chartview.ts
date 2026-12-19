// The geometry of the full-screen chart, free of the DOM so it can be tested:
// the pan and zoom of the view, and where the landmark names go.

export type Box = [number, number, number, number] // x0, z0, x1, z1 in metres
export interface Insets {
  top: number
  right: number
  bottom: number
  left: number
}

const MAX_SCALE = 0.2 // px per metre, about a kilometre across a phone

export class ChartView {
  scale = 0.01 // px per metre
  private cx = 0
  private cz = 0
  private w = 1
  private h = 1
  private minScale = 0.001
  private readonly box: Box
  private readonly outer: Box

  // `box` is the detailed chart, `outer` the wider land drawn around it. The
  // view never leaves the outer box, so no screen shape shows an empty band.
  constructor(box: Box, outer: Box) {
    this.box = box
    this.outer = outer
  }

  x(wx: number) {
    return this.w / 2 + (wx - this.cx) * this.scale
  }

  y(wz: number) {
    return this.h / 2 + (wz - this.cz) * this.scale
  }

  resize(w: number, h: number) {
    this.w = Math.max(1, w)
    this.h = Math.max(1, h)
    const [x0, z0, x1, z1] = this.box
    const [ox0, oz0, ox1, oz1] = this.outer
    this.minScale = Math.max(
      0.9 * Math.min(this.w / (x1 - x0), this.h / (z1 - z0)),
      this.w / (ox1 - ox0),
      this.h / (oz1 - oz0),
    )
    this.scale = limit(this.scale, this.minScale, MAX_SCALE)
    this.keepInside()
  }

  // Show a box inside the part of the screen the controls leave free.
  fit([x0, z0, x1, z1]: Box, inset: Insets) {
    const w = Math.max(1, this.w - inset.left - inset.right)
    const h = Math.max(1, this.h - inset.top - inset.bottom)
    this.scale = limit(Math.min(w / Math.max(1, x1 - x0), h / Math.max(1, z1 - z0)), this.minScale, MAX_SCALE)
    this.cx = (x0 + x1) / 2 + (inset.right - inset.left) / 2 / this.scale
    this.cz = (z0 + z1) / 2 + (inset.bottom - inset.top) / 2 / this.scale
    this.keepInside()
  }

  centre(wx: number, wz: number, scale = this.scale) {
    this.scale = limit(scale, this.minScale, MAX_SCALE)
    this.cx = wx
    this.cz = wz
    this.keepInside()
  }

  pan(dx: number, dy: number) {
    this.cx -= dx / this.scale
    this.cz -= dy / this.scale
    this.keepInside()
  }

  // Zoom about a screen point: what is under the finger stays under it.
  zoom(px: number, py: number, factor: number) {
    const before = this.scale
    this.scale = limit(before * factor, this.minScale, MAX_SCALE)
    this.cx += (px - this.w / 2) * (1 / before - 1 / this.scale)
    this.cz += (py - this.h / 2) * (1 / before - 1 / this.scale)
    this.keepInside()
  }

  private keepInside() {
    const [x0, z0, x1, z1] = this.outer
    const hw = this.w / 2 / this.scale,
      hh = this.h / 2 / this.scale
    this.cx = limit(this.cx, x0 + hw, x1 - hw)
    this.cz = limit(this.cz, z0 + hh, z1 - hh)
  }
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

// Names beside their dots, most important first. A name that would cover
// another one, a control or the screen edge is left out until the player
// zooms in and there is room for it.
export function placeLabels<T extends { x: number; y: number; w: number }>(
  labels: T[],
  lineHeight: number,
  blocked: Rect[],
  width: number,
  height: number,
) {
  const taken = [...blocked]
  const placed: { label: T; x: number; y: number }[] = [] // left edge, middle
  for (const label of labels) {
    const { x, y, w } = label
    const spots = [
      [x + 7, y],
      [x - 7 - w, y],
      [x - w / 2, y + 7 + lineHeight / 2],
      [x - w / 2, y - 7 - lineHeight / 2],
    ]
    for (const [lx, ly] of spots) {
      const r = { x: lx - 2, y: ly - lineHeight / 2, w: w + 4, h: lineHeight }
      if (r.x < 4 || r.y < 4 || r.x + r.w > width - 4 || r.y + r.h > height - 4) continue
      if (taken.some((t) => overlaps(r, t))) continue
      taken.push(r)
      placed.push({ label, x: lx, y: ly })
      break
    }
  }
  return placed
}

export function overlaps(a: Rect, b: Rect) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

function limit(v: number, low: number, high: number) {
  // A range turned inside out by rounding settles on its middle.
  return low > high ? (low + high) / 2 : Math.min(high, Math.max(low, v))
}

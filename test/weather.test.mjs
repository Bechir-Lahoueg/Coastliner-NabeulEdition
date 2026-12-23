import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { presets, sunAt, times, Weather, DEFAULT_TIME, DEFAULT_WEATHER } from '../src/environment/weather.ts'

function world() {
  return {
    uClear: { value: 0 },
    uCloud: { value: 1 },
    uStars: { value: 0 },
    uHaze: { value: 1 },
    uLight: { value: new Vector3(-0.18, 0.21, -1).normalize() },
    uSunColor: { value: new Vector3() },
    uSkyTint: { value: new Vector3() },
    uHorizon: { value: new Vector3() },
    uAmbient: { value: new Vector3() },
  }
}

test('the sun at Nabeul in July: high at noon, east in the morning, down at night', () => {
  const noon = sunAt(times.noon.hour)
  assert.ok(noon.elevation > (70 * Math.PI) / 180 && noon.elevation < (80 * Math.PI) / 180, `noon ${noon.elevation}`)
  const morning = sunAt(times.morning.hour)
  assert.ok(morning.direction.x > 0.5, 'morning sun in the east')
  assert.ok(morning.direction.y > 0.3)
  const afternoon = sunAt(times.afternoon.hour)
  assert.ok(afternoon.direction.x < -0.3, 'afternoon sun in the west')
  assert.ok(afternoon.elevation > (30 * Math.PI) / 180)
  assert.ok(sunAt(times.night.hour).elevation < 0)
  assert.ok(Math.abs(sunAt(times.dawn.hour).elevation) < (8 * Math.PI) / 180, 'dawn near the horizon')
  assert.ok(Math.abs(sunAt(times.sunset.hour).elevation) < (8 * Math.PI) / 180, 'sunset near the horizon')
})

test('the heavy storm preset leaves the original look untouched', () => {
  const w = world()
  const weather = new Weather(w, null)
  weather.set('storm', 'afternoon', true)
  assert.equal(w.uClear.value, 0)
  assert.equal(w.uHaze.value, 1)
  assert.ok(w.uLight.value.distanceTo(new Vector3(-0.18, 0.21, -1).normalize()) < 1e-6)
  assert.equal(weather.current.sea, 1)
  assert.equal(weather.current.exposure, 1)
  assert.ok(weather.rain && weather.lightning && weather.heavy)
})

test('the default is a sunny afternoon that blends in over time', () => {
  const w = world()
  const weather = new Weather(w, null)
  weather.set(DEFAULT_WEATHER, DEFAULT_TIME, true)
  assert.equal(presets[DEFAULT_WEATHER].name, 'Sunny / clear')
  assert.equal(w.uClear.value, 1)
  assert.ok(w.uLight.value.y > 0.5, 'sun well up in the afternoon')
  assert.ok(w.uSunColor.value.x > 1)
  assert.ok(!weather.rain && !weather.lightning && !weather.heavy)
  assert.ok(weather.current.sea < 0.5)
  // Switching to the storm eases the values rather than snapping.
  weather.set('storm', 'afternoon')
  weather.update(0.5)
  assert.ok(w.uClear.value < 1 && w.uClear.value > 0.3, `blending ${w.uClear.value}`)
  for (let i = 0; i < 200; i++) weather.update(0.1)
  assert.ok(w.uClear.value < 0.01)
  // A URL haze override wins over the preset.
  const forced = new Weather(world(), 0.3)
  forced.set('fog', 'noon', true)
  assert.equal(forced.current.haze, 0.3)
})

test('dawn and sunset keep the sun up, warm and bright instead of fading to night', () => {
  for (const time of ['dawn', 'sunset']) {
    const w = world()
    const weather = new Weather(w, null)
    weather.set('clear', time, true)
    const sun = w.uSunColor.value
    const horizon = w.uHorizon.value
    assert.ok(w.uLight.value.distanceTo(sunAt(times[time].hour).direction) < 1e-6, `${time}: lit by the sun, not the moon`)
    assert.ok(sun.x > 1, `${time}: sunlight ${sun.x}`)
    assert.ok(sun.x > sun.z * 2, `${time}: warm sunlight`)
    assert.ok(horizon.x > horizon.z * 1.5, `${time}: warm horizon`)
  }
})

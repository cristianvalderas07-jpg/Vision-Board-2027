import { describe, it, expect } from 'vitest'
import { haversine, fmtDistance, fmtDuration, within, boundsOf, homeArea, googleDirections, appleDirections } from '../src/lib/geo'

const bondi = { lat: -33.8915, lng: 151.2767 }
const opera = { lat: -33.8568, lng: 151.2153 }
const madrid = { lat: 40.4168, lng: -3.7038 }

describe('straight-line distances', () => {
  it('matches known distances', () => {
    expect(haversine(bondi, opera) / 1000).toBeCloseTo(6.9, 0) // ~6.9 km
    expect(haversine(bondi, madrid) / 1000).toBeGreaterThan(17600)
    expect(haversine(bondi, madrid) / 1000).toBeLessThan(17800)
    expect(haversine(bondi, bondi)).toBe(0)
    // across the antimeridian
    expect(haversine({ lat: 0, lng: 179.9 }, { lat: 0, lng: -179.9 })).toBeLessThan(23000)
  })
  it('formats', () => {
    expect(fmtDistance(4)).toBe('10 m')
    expect(fmtDistance(437)).toBe('440 m')
    expect(fmtDistance(6912)).toBe('6.9 km')
    expect(fmtDistance(1000)).toBe('1 km')
    expect(fmtDistance(17_654_321)).toBe('17,654 km')
    expect(fmtDuration(1800)).toBe('30 min')
    expect(fmtDuration(5400)).toBe('1 h 30 min')
    expect(fmtDuration(10)).toBe('1 min')
  })
  it('radius filter sorts nearest first and respects the radius', () => {
    const r = within(bondi, [{ id: 'o', ...opera }, { id: 'm', ...madrid }, { id: 'b', ...bondi }], 10_000)
    expect(r.map((x) => x.id)).toEqual(['b', 'o'])
  })
  it('bounds and the home area ignore one faraway trip', () => {
    expect(boundsOf([])).toBeNull()
    expect(boundsOf([bondi, opera])).toEqual([[-33.8915, 151.2153], [-33.8568, 151.2767]])
    const home = homeArea([bondi, opera, { lat: -33.87, lng: 151.2 }, madrid])
    expect(home).not.toContainEqual(madrid)
    expect(home).toHaveLength(3)
  })
  it('external directions links need no key', () => {
    expect(googleDirections(opera, 'transit')).toBe('https://www.google.com/maps/dir/?api=1&destination=-33.856800%2C151.215300&travelmode=transit')
    expect(appleDirections(opera, 'walk', bondi)).toContain('dirflg=w')
  })
})

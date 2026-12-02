import { describe, expect, it } from 'vitest'
import { G2_ROUTES } from '$lib/data/routes'
import { buildCockpitCommandGroups, resolveCockpitCommand } from '$lib/domain/commands'

describe('Cockpit Command Registry (src/lib/domain/commands.ts)', () => {
  it('builds unique command IDs across all groups for every Port Union G2 route', () => {
    for (const activeRoute of G2_ROUTES) {
      const groups = buildCockpitCommandGroups({
        routes: G2_ROUTES,
        activeRoute,
        activeCheckpointId: activeRoute.checkpoints[0].id,
        isPlaying: false,
        speedMultiplier: 1,
        layoutMode: 'split',
        mapTheme: 'day',
        playerVehicle: 'tesla',
        fsdCameraStyle: 'chase',
        quizMode: false,
        voiceEnabled: false,
      })

      expect(groups.map((g) => g.id)).toEqual(['checkpoints', 'maneuvers', 'routes', 'controls'])

      const allItems = groups.flatMap((g) => g.items)
      const uniqueIds = new Set(allItems.map((i) => i.id))
      expect(uniqueIds.size).toBe(allItems.length)

      // Every active-route checkpoint is searchable & resolvable
      const cpGroup = groups[0]
      expect(cpGroup.items.length).toBe(activeRoute.checkpoints.length)
      for (const cp of activeRoute.checkpoints) {
        const resolved = resolveCockpitCommand(groups, `cp:${cp.id}`)
        expect(resolved?.action).toEqual({ type: 'jump-checkpoint', checkpointId: cp.id })
        expect(resolved?.keywords).toContain(cp.street)
      }
    }
  })

  it('includes all 4 G2 maneuver studios and both Port Union routes', () => {
    const groups = buildCockpitCommandGroups({
      routes: G2_ROUTES,
      activeRoute: G2_ROUTES[0],
      activeCheckpointId: G2_ROUTES[0].checkpoints[0].id,
      isPlaying: true,
      speedMultiplier: 2,
      layoutMode: 'fsd',
      mapTheme: 'night',
      playerVehicle: 'coupe',
      fsdCameraStyle: 'driver',
      quizMode: true,
      voiceEnabled: true,
    })

    const maneuvers = groups.find((g) => g.id === 'maneuvers')
    expect(maneuvers?.items.map((i) => i.id)).toEqual([
      'maneuver:uphill-park',
      'maneuver:parallel-park',
      'maneuver:three-point-turn',
      'maneuver:reverse-park',
    ])

    const routes = groups.find((g) => g.id === 'routes')
    expect(routes?.items.length).toBe(G2_ROUTES.length)
    expect(routes?.items[0].active).toBe(true)
    expect(routes?.items[1].active).toBe(false)

    // Dynamic control labels reflect current simulator state
    expect(resolveCockpitCommand(groups, 'action:toggle-play')?.label).toContain('Pause')
    expect(resolveCockpitCommand(groups, 'action:cycle-speed')?.label).toContain('2×')
    expect(resolveCockpitCommand(groups, 'action:toggle-camera')?.label).toContain('Chase Cam')
    expect(resolveCockpitCommand(groups, 'action:toggle-quiz')?.badge).toBe('ON')
    expect(resolveCockpitCommand(groups, 'action:toggle-voice')?.badge).toBe('ON')
    expect(resolveCockpitCommand(groups, 'unknown:id')).toBeUndefined()
  })
})

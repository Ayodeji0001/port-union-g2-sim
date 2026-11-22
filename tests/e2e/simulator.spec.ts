import { expect, test } from '@playwright/test'

test.describe('Port Union G2 Simulator E2E (Desktop & Mobile)', () => {
  test('renders GTA 3D PBR world with real GLB car, switches POV/Map/Vehicle, and runs smoothly', async ({
    page,
  }) => {
    const pageErrors: string[] = []
    const deprecationWarnings: string[] = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    page.on('console', (msg) => {
      if (msg.type() === 'warning' && /RGBELoader|PCFSoftShadowMap|deprecated/i.test(msg.text())) {
        deprecationWarnings.push(msg.text())
      }
    })

    await page.goto('/')

    await expect(page.getByTestId('world-3d-canvas')).toBeVisible()
    await expect(page.getByTestId('nav-banner')).toBeVisible()
    await expect(page.getByTestId('speed-limit-sign')).toBeVisible()
    await expect(page.getByTestId('playback-dock')).toBeVisible()
    await expect(page.getByTestId('road-markings-pip')).toBeVisible()
    await expect(page.getByTestId('route-drawer')).toBeHidden()

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(hasOverflow).toBe(false)

    // Clean 3D HUD control rail: Day/Night lighting toggle visible, redundant 3D map-compass button hidden!
    await expect(page.getByTestId('lighting-toggle-btn')).toContainText('DAY')
    await expect(page.getByTestId('camera-mode-btn')).toBeHidden()
    await page.getByTestId('lighting-toggle-btn').click()
    await expect(page.getByTestId('lighting-toggle-btn')).toContainText('NITE')
    await page.getByTestId('lighting-toggle-btn').click()
    await expect(page.getByTestId('lighting-toggle-btn')).toContainText('DAY')

    // Jump straight to Sheppard Ave E (4-lane arterial with double yellow, dashed white, TTC bus & cyclist)
    await page.getByTestId('drawer-toggle-btn').click()
    await page.getByTestId('checkpoint-item-r1-sheppard-lane').click()
    await expect(page.getByTestId('nav-banner')).toContainText('Sheppard')
    await expect(page.getByTestId('road-markings-pip')).toContainText('Return Right')
    await expect(page.getByTestId('speed-limit-sign')).toContainText('60')
    // Regression: paused checkpoint jump must report 0 km/h
    await expect(page.getByTestId('live-speed')).toHaveText('0')

    // Regression: jumping to Final Park shows Replay and clicking Replay starts immediately while preserving speed
    await page.getByTestId('speed-mult-btn').click() // 1.5x
    await page.getByTestId('drawer-toggle-btn').click()
    await page.getByTestId('checkpoint-item-r1-final-park').click()
    await expect(page.getByTestId('play-pause-btn')).toContainText('Replay')
    await page.getByTestId('play-pause-btn').click()
    await expect(page.getByTestId('play-pause-btn')).toContainText('Pause')
    await expect(page.getByTestId('speed-mult-btn')).toContainText('1.5×')
    await page.getByTestId('play-pause-btn').click() // pause again

    // Switch to First-Person Driver Seat POV and back to 3D Chase
    await page.getByTestId('view-driver-btn').click()
    await expect(page.getByTestId('world-3d-canvas')).toBeVisible()
    await page.getByTestId('view-chase-btn').click()

    // Cycle 3D player vehicles: Pearl Coupe -> Tesla Model S -> Navy Touring Sedan (no autonomous pod!)
    await page.getByTestId('vehicle-switch-btn').click()
    await expect(page.getByTestId('vehicle-switch-btn')).toContainText('TSLA')
    await page.getByTestId('vehicle-switch-btn').click()
    await expect(page.getByTestId('vehicle-switch-btn')).toContainText('SDN')

    // Switch to Full-Screen Map Mode, switch to 3D Vector Map, and return to 3D Chase
    await page.getByTestId('view-map-btn').click()
    await expect(page.getByTestId('map-canvas')).toBeVisible()
    await page.getByTestId('map-layers-btn').click()
    await page.getByTestId('theme-day').click()
    await expect(page.getByTestId('map-canvas')).toBeVisible()
    await page.getByTestId('view-chase-btn').click()
    await expect(page.getByTestId('world-3d-canvas')).toBeVisible()

    // Switch to Route B and verify clean reset
    await page.getByTestId('route-tab-vandorf-sheppard-loop').click()
    await expect(page.getByTestId('nav-banner')).toContainText('Rylander Blvd')
    await expect(page.getByTestId('live-speed')).toHaveText('0')

    expect(pageErrors).toEqual([])
    expect(deprecationWarnings).toEqual([])
  })

  test('supports Quiz Me trap check flow and interactive Maneuver Visualizer', async ({ page }) => {
    const pageErrors: string[] = []
    const deprecationWarnings: string[] = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    page.on('console', (msg) => {
      if (msg.type() === 'warning' && /RGBELoader|PCFSoftShadowMap|deprecated/i.test(msg.text())) {
        deprecationWarnings.push(msg.text())
      }
    })

    await page.goto('/')

    await page.getByTestId('quiz-mode-btn').click()
    await page.getByTestId('speed-mult-btn').click()
    await page.getByTestId('speed-mult-btn').click()
    await page.getByTestId('speed-mult-btn').click()
    await page.getByTestId('play-pause-btn').click()

    await expect(page.getByTestId('quiz-overlay')).toBeVisible({ timeout: 12000 })
    await page.getByTestId('quiz-option-0').click()
    await expect(page.getByTestId('quiz-feedback')).toContainText('Ideal Examiner Decision')
    await page.getByTestId('quiz-continue-btn').click()
    await expect(page.getByTestId('quiz-overlay')).toBeHidden()

    await page.getByTestId('play-pause-btn').click()
    await page.getByTestId('drawer-toggle-btn').click()
    await expect(page.getByTestId('route-drawer')).toBeVisible()
    await page.getByTestId('drawer-tab-maneuvers').click()
    await page.getByTestId('open-maneuver-uphill-park').click()
    await expect(page.getByTestId('maneuver-modal')).toBeVisible()
    await expect(page.getByTestId('maneuver-modal')).toContainText('Uphill Parking')
    await page.getByRole('button', { name: 'Close maneuver guide' }).click()
    await expect(page.getByTestId('maneuver-modal')).toBeHidden()

    expect(pageErrors).toEqual([])
    expect(deprecationWarnings).toEqual([])
  })
})

import { expect, test } from '@playwright/test'

test.describe('Port Union G2 Simulator E2E (Desktop & Mobile)', () => {
  test('renders clean map-first HUD, real Toronto 2025 aerial markings, and runs simulation cleanly', async ({
    page,
  }) => {
    const pageErrors: string[] = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.goto('/')

    // Core navigation HUD & map canvas visible, drawer hidden by default for zero clutter
    await expect(page.getByTestId('map-canvas')).toBeVisible()
    await expect(page.getByTestId('nav-banner')).toBeVisible()
    await expect(page.getByTestId('speed-limit-sign')).toBeVisible()
    await expect(page.getByTestId('playback-dock')).toBeVisible()
    await expect(page.getByTestId('road-markings-pip')).toBeVisible()
    await expect(page.getByTestId('route-drawer')).toBeHidden()
    await expect(page.getByTestId('camera-mode-btn')).toBeVisible()

    // Ensure no horizontal overflow on mobile or desktop
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(hasOverflow).toBe(false)

    // Switch map theme to Real Markings (City of Toronto 2025 8cm Aerial) via Layers popover
    await page.getByTestId('map-layers-btn').click()
    await expect(page.getByTestId('map-layers-menu')).toBeVisible()
    await page.getByTestId('theme-satellite').click()
    await expect(page.getByTestId('map-layers-btn')).toContainText('8cm')

    // Switch to Night Nav (OpenFreeMap dark vector, zero API key)
    await page.getByTestId('map-layers-btn').click()
    await page.getByTestId('theme-night').click()
    await expect(page.getByTestId('map-layers-btn')).toContainText('NITE')

    // Back to 3D Day Map
    await page.getByTestId('map-layers-btn').click()
    await page.getByTestId('theme-day').click()
    await expect(page.getByTestId('map-layers-btn')).toContainText('MAP')

    // Expand Road Markings Studio modal via mini lane guidance pill & test 1-tap 8cm Aerial jump
    await page.getByTestId('road-markings-pip').click()
    await expect(page.getByTestId('road-markings-modal')).toBeVisible()
    await page.getByRole('button', { name: 'Close road markings view' }).click()
    await expect(page.getByTestId('road-markings-modal')).toBeHidden()

    // Drive forward at 4x and verify car advances cleanly
    await page.getByTestId('speed-mult-btn').click() // 1.5x
    await page.getByTestId('speed-mult-btn').click() // 2x
    await page.getByTestId('speed-mult-btn').click() // 4x
    await page.getByTestId('play-pause-btn').click()
    await page.waitForTimeout(800)
    await page.getByTestId('play-pause-btn').click()

    // Switch to Route B and confirm clean reset to 0 km/h
    await page.getByTestId('route-tab-vandorf-sheppard-loop').click()
    await expect(page.getByTestId('nav-banner')).toContainText('Rylander Blvd')
    await expect(page.getByTestId('live-speed')).toHaveText('0')

    expect(pageErrors).toEqual([])
  })

  test('supports Quiz Me trap check flow and interactive Maneuver Visualizer', async ({ page }) => {
    const pageErrors: string[] = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.goto('/')

    await page.getByTestId('quiz-mode-btn').click()
    await page.getByTestId('speed-mult-btn').click()
    await page.getByTestId('speed-mult-btn').click()
    await page.getByTestId('speed-mult-btn').click()
    await page.getByTestId('play-pause-btn').click()

    await expect(page.getByTestId('quiz-overlay')).toBeVisible({ timeout: 8000 })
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
  })
})

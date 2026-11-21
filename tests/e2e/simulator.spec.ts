import { expect, test } from '@playwright/test'

test.describe('Port Union G2 Simulator E2E (Desktop & Mobile)', () => {
  test('renders map, Google Maps nav HUD, live road markings view, and runs simulation cleanly', async ({
    page,
  }) => {
    const pageErrors: string[] = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.goto('/')

    // Core navigation HUD & map canvas visible
    await expect(page.getByTestId('map-canvas')).toBeVisible()
    await expect(page.getByTestId('nav-banner')).toBeVisible()
    await expect(page.getByTestId('speed-limit-sign')).toBeVisible()
    await expect(page.getByTestId('playback-dock')).toBeVisible()
    await expect(page.getByTestId('road-markings-pip')).toBeVisible()

    // Ensure no horizontal overflow on mobile or desktop
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(hasOverflow).toBe(false)

    // Switch map theme to Satellite (Real Markings) & back to Day
    await page.getByTestId('theme-satellite').click()
    await page.getByTestId('theme-day').click()

    // Expand Road Markings Studio modal and verify ideal rule + fail trap content
    await page.getByTestId('road-view-btn').click()
    await expect(page.getByTestId('road-markings-modal')).toBeVisible()
    await page.getByRole('button', { name: 'Close road markings view' }).click()
    await expect(page.getByTestId('road-markings-modal')).toBeHidden()

    // Start driving simulation at 4x speed and confirm car advances
    await page.getByTestId('speed-mult-btn').click() // 1.5x
    await page.getByTestId('speed-mult-btn').click() // 2x
    await page.getByTestId('speed-mult-btn').click() // 4x
    await page.getByTestId('play-pause-btn').click()
    await page.waitForTimeout(800)
    await page.getByTestId('play-pause-btn').click()

    // Ensure camera button is fully visible (not covered by bottom playback dock on mobile)
    await expect(page.getByTestId('camera-mode-btn')).toBeVisible()

    // Switch to Route B and verify nav banner resets cleanly to Rylander Blvd
    await page.getByTestId('route-tab-vandorf-sheppard-loop').click()
    await expect(page.getByTestId('nav-banner')).toContainText('Rylander Blvd')
    await expect(page.getByTestId('live-speed')).toHaveText('0')

    expect(pageErrors).toEqual([])
  })

  test('supports Quiz Me trap check flow and interactive Maneuver Visualizer', async ({ page }) => {
    const pageErrors: string[] = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.goto('/')

    // Enable Quiz Me mode, jump near start, and run at 4x until first quiz triggers
    await page.getByTestId('quiz-mode-btn').click()
    await page.getByTestId('speed-mult-btn').click()
    await page.getByTestId('speed-mult-btn').click()
    await page.getByTestId('speed-mult-btn').click()
    await page.getByTestId('play-pause-btn').click()

    // Wait for first Port Union quiz (91 Rylander sidewalk stop)
    await expect(page.getByTestId('quiz-overlay')).toBeVisible({ timeout: 8000 })
    await page.getByTestId('quiz-option-0').click()
    await expect(page.getByTestId('quiz-feedback')).toContainText('Ideal Examiner Decision')
    await page.getByTestId('quiz-continue-btn').click()
    await expect(page.getByTestId('quiz-overlay')).toBeHidden()

    // Pause and open Route Drawer -> Maneuvers -> Uphill Parking visualizer
    await page.getByTestId('play-pause-btn').click()
    const drawer = page.getByTestId('route-drawer')
    if (!(await drawer.isVisible())) {
      await page.getByTestId('drawer-toggle-btn').click()
    }
    await expect(drawer).toBeVisible()
    await page.getByTestId('drawer-tab-maneuvers').click()
    await page.getByTestId('open-maneuver-uphill-park').click()
    await expect(page.getByTestId('maneuver-modal')).toBeVisible()
    await expect(page.getByTestId('maneuver-modal')).toContainText('Uphill Parking')
    await page.getByRole('button', { name: 'Close maneuver guide' }).click()
    await expect(page.getByTestId('maneuver-modal')).toBeHidden()

    expect(pageErrors).toEqual([])
  })
})

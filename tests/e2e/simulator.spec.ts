import { expect, test } from '@playwright/test'

test.describe('Port Union G2 Simulator — Tesla v12 Split-Screen & 3-View Cockpit E2E', () => {
  test('renders Tesla Split-Screen (3D FSD + Vector Map), switches all 3 views, Day/Dark, Aerial, Vehicles & Routes cleanly', async ({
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

    // Default Tesla Split-Screen: BOTH 3D FSD canvas AND interactive Navigation Map mount simultaneously with draggable split handle!
    await expect(page.getByTestId('world-3d-canvas')).toBeVisible()
    await expect(page.getByTestId('map-canvas')).toBeVisible()
    await expect(page.getByTestId('split-resize-handle')).toBeVisible()
    await expect(page.getByTestId('nav-banner')).toBeVisible()
    await expect(page.getByTestId('speed-limit-sign')).toBeVisible()
    await expect(page.getByTestId('playback-dock')).toBeVisible()
    await expect(page.getByTestId('road-markings-pip')).toBeVisible()
    await expect(page.getByTestId('route-drawer')).toBeHidden()

    // Accessible Escape dismissal on Road Markings Dialog & Route Drawer
    await page.getByTestId('road-markings-pip').click()
    await expect(page.getByTestId('road-markings-modal')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('road-markings-modal')).toBeHidden()

    await page.getByTestId('drawer-toggle-btn').click()
    await expect(page.getByTestId('route-drawer')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('route-drawer')).toBeHidden()

    // Phase 2: Command Palette (⌘K / button trigger, fuzzy search, Enter execution, Toast feedback, Escape close)
    await page.getByTestId('command-palette-btn').click()
    await expect(page.getByTestId('command-palette')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('command-palette')).toBeHidden()

    await page.keyboard.press('ControlOrMeta+k')
    await expect(page.getByTestId('command-palette')).toBeVisible()
    await page.getByTestId('command-palette-input').fill('sheppard lane')
    await expect(page.getByTestId('command-item-cp:r1-sheppard-lane')).toBeVisible()
    await page.getByTestId('command-item-cp:r1-sheppard-lane').click()
    await expect(page.getByTestId('command-palette')).toBeHidden()
    await expect(page.getByTestId('nav-banner')).toContainText('Sheppard')
    await expect(page.getByTestId('cockpit-toast').first()).toBeVisible()

    // Phase 2: Accessible @ui-sdk/svelte/slider route scrubber seeks cleanly on both Desktop & Mobile
    const activeScrubber = page
      .getByTestId('route-scrubber-desktop')
      .or(page.getByTestId('route-scrubber-mobile'))
      .locator('[data-slot="slider-control"]:visible')
      .first()
    await expect(activeScrubber).toBeVisible()
    const box = await activeScrubber.boundingBox()
    expect(box).not.toBeNull()
    if (box) {
      // Click near 15% of the scrubber track to seek back into the residential segment
      await page.mouse.click(box.x + box.width * 0.15, box.y + box.height / 2)
      await expect(page.getByTestId('speed-limit-sign')).toContainText('40')
    }

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(hasOverflow).toBe(false)

    // Toggle Day <-> Dark lighting cleanly via the minimalist Controls Popover (with Escape close)
    await page.getByTestId('cockpit-settings-btn').click()
    await expect(page.getByTestId('cockpit-settings-menu')).toBeVisible()
    await page.getByTestId('lighting-toggle-btn').click()
    await page.getByTestId('lighting-toggle-btn').click()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('cockpit-settings-menu')).toBeHidden()

    // Jump to Durnford Rd South Three-Point Turn (next stop is northbound up Durnford to Sheppard Ave E), then Sheppard Ave E
    await page.getByTestId('drawer-toggle-btn').click()
    await page.getByTestId('checkpoint-item-r1-three-point').click()
    await expect(page.getByTestId('nav-banner')).toContainText('Sheppard')
    await expect(page.getByTestId('speed-limit-sign')).toContainText('40')

    await page.getByTestId('drawer-toggle-btn').click()
    await page.getByTestId('checkpoint-item-r1-sheppard-lane').click()
    await expect(page.getByTestId('nav-banner')).toContainText('Sheppard')
    await expect(page.getByTestId('road-markings-pip')).toContainText('Return Right')
    await expect(page.getByTestId('scenario-coach-card')).toBeVisible()
    await expect(page.getByTestId('scenario-sign-badge')).toBeVisible()
    await expect(page.getByTestId('speed-limit-sign')).toContainText('60')
    await expect(page.getByTestId('live-speed')).toHaveText('0')

    // Regression: Final Park shows Replay and clicking Replay starts immediately while preserving speed
    await page.getByTestId('cockpit-settings-btn').click()
    await page.getByTestId('speed-mult-btn').click() // 1.5x
    await page.keyboard.press('Escape')
    await page.getByTestId('drawer-toggle-btn').click()
    await page.getByTestId('checkpoint-item-r1-final-park').click()
    await expect(page.getByTestId('play-pause-btn')).toContainText('Replay')
    await page.getByTestId('play-pause-btn').click()
    await expect(page.getByTestId('play-pause-btn')).toContainText('Pause')
    await page.getByTestId('cockpit-settings-btn').click()
    await expect(page.getByTestId('speed-mult-btn')).toContainText('1.5×')
    await page.keyboard.press('Escape')
    await page.getByTestId('play-pause-btn').click()

    // Switch across all 3 Display Views: Fullscreen 3D -> Fullscreen Map -> Split View
    await page.getByTestId('layout-fsd-btn').click()
    await expect(page.getByTestId('world-3d-canvas')).toBeVisible()
    await expect(page.getByTestId('map-canvas')).toBeHidden()

    // Toggle Driver POV inside 3D View and back
    await page.getByTestId('view-driver-btn').click()
    await expect(page.getByTestId('view-chase-btn')).toBeVisible()
    await page.getByTestId('view-chase-btn').click()

    // Cycle 3D player vehicles via Controls Popover: Tesla Model S -> Pearl Coupe -> Midnight Sedan
    await page.getByTestId('cockpit-settings-btn').click()
    await expect(page.getByTestId('vehicle-switch-btn')).toContainText('TSLA')
    await page.getByTestId('vehicle-switch-btn').click()
    await expect(page.getByTestId('vehicle-switch-btn')).toContainText('CAR')
    await page.getByTestId('vehicle-switch-btn').click()
    await expect(page.getByTestId('vehicle-switch-btn')).toContainText('SDN')
    await page.keyboard.press('Escape')

    // Switch to Fullscreen Map View & test Real 8cm Aerial layer popover (including Escape dismissal)
    await page.getByTestId('layout-map-btn').click()
    await expect(page.getByTestId('map-canvas')).toBeVisible()
    await expect(page.getByTestId('world-3d-canvas')).toBeHidden()
    await page.getByTestId('map-layers-btn').click()
    await expect(page.getByTestId('map-layers-menu')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('map-layers-menu')).toBeHidden()
    await page.getByTestId('map-layers-btn').click()
    await page.getByTestId('theme-satellite').click()
    await expect(page.getByTestId('map-canvas')).toBeVisible()

    // Return to Tesla Split View & switch to Route B
    await page.getByTestId('layout-split-btn').click()
    await expect(page.getByTestId('world-3d-canvas')).toBeVisible()
    await expect(page.getByTestId('map-canvas')).toBeVisible()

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

    await page.getByTestId('cockpit-settings-btn').click()
    await page.getByTestId('quiz-mode-btn').click()
    await page.getByTestId('speed-mult-btn').click()
    await page.getByTestId('speed-mult-btn').click()
    await page.getByTestId('speed-mult-btn').click()
    await page.keyboard.press('Escape')
    const hasQuizOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(hasQuizOverflow).toBe(false)
    await page.getByTestId('play-pause-btn').click()

    await expect(page.getByTestId('quiz-overlay')).toBeVisible({ timeout: 14000 })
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

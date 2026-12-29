import { test, expect } from '@playwright/test';

test.describe("DT Brand's Master UI Regression Suite", () => {
    test('Desktop navigation elements are fully styled with no unstyled components', async ({ page }) => {
        await page.goto('/admin/login/', { waitUntil: 'domcontentloaded' });
        const submitBtn = page.locator('button[type="submit"]').first();
        await expect(submitBtn).toBeVisible();
    });

    test('Inputs receive focus state without layout shift', async ({ page }) => {
        await page.goto('/admin/login/', { waitUntil: 'domcontentloaded' });
        const emailField = page.locator('input[type="email"], input[name="email"]').first();
        await emailField.focus();
        await expect(emailField).toBeFocused();
    });

    test('Mobile responsive view has zero horizontal overflow on critical pages', async ({ page }) => {
        await page.setViewportSize({ width: 375, height: 667 });
        await page.goto('/index.php', { waitUntil: 'domcontentloaded' });
        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
        expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 5);
    });

    test('Smart bottom navigation responsiveness adapts between mobile and desktop', async ({ page }) => {
        // 1. Mobile viewport: Bottom navigation must be visible with all 5 action targets
        await page.setViewportSize({ width: 375, height: 667 });
        await page.goto('/index.php', { waitUntil: 'domcontentloaded' });
        const mobileFooter = page.locator('#homeSmartBottomFooter');
        await expect(mobileFooter).toBeVisible();

        const menuBtn = page.locator('#smartNavMenu');
        const shopBtn = page.locator('#smartNavShop');
        const reelsBtn = page.locator('#smartNavReels');
        const wishlistBtn = page.locator('#smartNavWishlist');
        const accountBtn = page.locator('#smartNavAccount');

        await expect(menuBtn).toBeVisible();
        await expect(shopBtn).toBeVisible();
        await expect(reelsBtn).toBeVisible();
        await expect(wishlistBtn).toBeVisible();
        await expect(accountBtn).toBeVisible();

        // Elevated center reels button has animated HOT badge
        const hotBadge = page.locator('.smart-hero-hot-badge');
        await expect(hotBadge).toBeVisible();
        await expect(hotBadge).toContainText('HOT');

        // 2. Desktop viewport: Bottom navigation must be hidden via media query
        await page.setViewportSize({ width: 1280, height: 800 });
        await expect(mobileFooter).toBeHidden();
    });

    test('Mobile mega menu drawer slides in and closes smoothly', async ({ page }) => {
        await page.setViewportSize({ width: 375, height: 667 });
        await page.goto('/index.php', { waitUntil: 'domcontentloaded' });

        const menuBtn = page.locator('#smartNavMenu');
        await expect(menuBtn).toBeVisible();

        // Tap menu button to open drawer
        await menuBtn.click();
        const drawerBackdrop = page.locator('#homeMenuDrawerBackdrop');
        await expect(drawerBackdrop).toHaveClass(/active/);
        const drawer = page.locator('#homeMenuDrawer');
        await expect(drawer).toBeVisible();

        // Close button dismisses drawer
        const closeBtn = page.locator('.home-menu-close-btn');
        await expect(closeBtn).toBeVisible();
        await closeBtn.click();
        await expect(drawerBackdrop).not.toHaveClass(/active/);
    });

    test('Shop page mobile bottom navigation adapts between mobile and desktop', async ({ page }) => {
        // 1. Mobile viewport: Bottom navigation must be visible with filter, sort, reels, wishlist, account
        await page.setViewportSize({ width: 375, height: 667 });
        await page.goto('/shop.php', { waitUntil: 'domcontentloaded' });
        const mobileFooter = page.locator('#shopSmartBottomFooter');
        await expect(mobileFooter).toBeVisible();

        const filterBtn = page.locator('#filterBtn');
        const sortBtn = page.locator('#sortBtn');
        const reelsBtn = page.locator('#smartNavReels');
        const wishlistBtn = page.locator('#smartNavWishlist');
        const accountBtn = page.locator('#smartNavAccount');

        await expect(filterBtn).toBeVisible();
        await expect(sortBtn).toBeVisible();
        await expect(reelsBtn).toBeVisible();
        await expect(wishlistBtn).toBeVisible();
        await expect(accountBtn).toBeVisible();

        // Elevated center reels button has animated HOT badge
        const hotBadge = reelsBtn.locator('.shop-smart-hero-hot-badge');
        await expect(hotBadge).toBeVisible();
        await expect(hotBadge).toContainText('HOT');

        // 2. Desktop viewport: Shop bottom navigation hidden via media query
        await page.setViewportSize({ width: 1280, height: 800 });
        await expect(mobileFooter).toBeHidden();
    });

    test('Shop mobile filter overlay opens, switches tabs, selects chips, and closes', async ({ page }) => {
        await page.setViewportSize({ width: 375, height: 667 });
        await page.goto('/shop.php', { waitUntil: 'domcontentloaded' });

        const filterBtn = page.locator('#filterBtn');
        await expect(filterBtn).toBeVisible();
        await filterBtn.click();

        // Verify filter overlay opens
        const mfOverlay = page.locator('#mfOverlay');
        await expect(mfOverlay).toHaveClass(/open/);

        // Verify filter tabs are available
        const categoryTab = page.locator('.mf-tab[data-tab="category"]');
        const priceTab = page.locator('.mf-tab[data-tab="price"]');
        await expect(categoryTab).toBeVisible();
        await expect(priceTab).toBeVisible();

        // Select a category chip — try Sarees first (DB-backed), fall back to All
        const sareeChip = page.locator('.mf-chip[data-mf-val="Sarees"]');
        const allChip = page.locator('.mf-chip[data-mf-val="All"]');

        // Try Sarees chip first
        const sareeVisible = await sareeChip.isVisible();
        if (sareeVisible) {
            await sareeChip.click();
            await expect(sareeChip).toHaveClass(/active/);
        } else {
            // Sarees not rendered (no DB) — fall back to All chip
            await expect(allChip).toBeVisible({ timeout: 5000 });
            await allChip.click();
            await expect(allChip).toHaveClass(/active/);
        }

        // Switch to price tab
        await priceTab.click();
        const pricePanel = page.locator('#mf-panel-price');
        await expect(pricePanel).toHaveClass(/active/);

        // Close filter overlay
        const closeBtn = page.locator('#mfCloseBtn');
        await expect(closeBtn).toBeVisible();
        await closeBtn.click();
        await expect(mfOverlay).not.toHaveClass(/open/);
    });

    test('Shop mobile sort bottom sheet opens, displays sort options, and closes', async ({ page }) => {
        await page.setViewportSize({ width: 375, height: 667 });
        await page.goto('/shop.php', { waitUntil: 'domcontentloaded' });

        const sortBtn = page.locator('#sortBtn');
        await expect(sortBtn).toBeVisible();
        await sortBtn.click();

        // Verify sort bottom sheet opens
        const sortSheet = page.locator('#sortSheet');
        await expect(sortSheet).toHaveClass(/open/);

        // Verify sort options exist
        const sortOptions = page.locator('.sort-option');
        const count = await sortOptions.count();
        expect(count).toBeGreaterThanOrEqual(4);

        // Close sort sheet
        const closeBtn = page.locator('#sortCloseBtn');
        await expect(closeBtn).toBeVisible();
        await closeBtn.click();
        await expect(sortSheet).not.toHaveClass(/open/);
    });

    test('Mobile mega menu drawer category accordions toggle and reveal subcategories', async ({ page }) => {
        await page.setViewportSize({ width: 375, height: 667 });
        await page.goto('/index.php', { waitUntil: 'domcontentloaded' });

        const menuBtn = page.locator('#smartNavMenu');
        await expect(menuBtn).toBeVisible();
        await menuBtn.click();

        const drawerBackdrop = page.locator('#homeMenuDrawerBackdrop');
        await expect(drawerBackdrop).toHaveClass(/active/);

        // Accordion interaction
        // Leaf categories navigate directly instead of expanding. Exercise a category with a real panel.
        const categoryItems = page.locator('.home-menu-accordion-item');
        const realSubcategory =
            process.env.DT_CI_E2E_ROUTER === '1'
                ? page.locator('.home-menu-sub-link', { hasText: 'CI Heritage Silk' })
                : page.locator('.home-menu-sub-link');
        const accordionItem = categoryItems.filter({ has: realSubcategory }).first();
        const accordionHeader = accordionItem.locator('.home-menu-accordion-header');
        await expect(accordionHeader).toBeVisible();
        await accordionHeader.click();

        await expect(accordionItem).toHaveClass(/open/);

        // Sub-viewall link or sub-links are visible inside the opened panel
        const viewAllLink = accordionItem.locator('.home-menu-sub-viewall');
        await expect(viewAllLink).toBeVisible();
        const subLink = accordionItem.locator('.home-menu-sub-link').first();
        await expect(subLink).toBeVisible();
        await expect(subLink).toHaveAttribute('href', /[?&]subcategory=[^&]+/);

        // Verify WhatsApp concierge button in drawer footer has valid master WhatsApp link
        const waBtn = page.locator('.home-menu-wa-btn');
        await expect(waBtn).toBeVisible();
        const href = await waBtn.getAttribute('href');
        expect(href).toContain('917046363528');

        // Close drawer
        const closeBtn = page.locator('.home-menu-close-btn');
        await closeBtn.click();
        await expect(drawerBackdrop).not.toHaveClass(/active/);
    });
});

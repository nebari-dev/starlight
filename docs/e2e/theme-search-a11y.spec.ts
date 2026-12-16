import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// The theme picker is the Nebari icon toggle button (a rounded sun/moon button
// that replaces Starlight's default <select>). Two instances exist (desktop
// header + mobile sidebar); the first is the desktop one.
const THEME_TOGGLE = '.nbr-theme-toggle';

test('theme toggle switches data-theme between light and dark', async ({
  page,
}) => {
  await page.goto('/');
  const html = page.locator('html');
  const toggle = page.locator(THEME_TOGGLE).first();

  // Force a known starting state, then click the toggle to flip it.
  await html.evaluate((el) => el.setAttribute('data-theme', 'light'));
  await toggle.click();
  await expect(html).toHaveAttribute('data-theme', 'dark');

  await toggle.click();
  await expect(html).toHaveAttribute('data-theme', 'light');

  // Verify the Nebari accent token is populated (non-empty custom property).
  const accent = await html.evaluate((el) =>
    getComputedStyle(el).getPropertyValue('--sl-color-accent').trim(),
  );
  expect(accent.length).toBeGreaterThan(0);
});

test('the header theme toggle is reachable on mobile only when there is no sidebar', async ({
  page,
}) => {
  const html = page.locator('html');
  const toggle = page.locator(`header.header ${THEME_TOGGLE}`);

  for (const width of [320, 375, 799]) {
    await page.setViewportSize({ width, height: 800 });

    // Splash pages have no drawer, so the header has to carry the toggle.
    await page.goto('/');
    await expect(page.locator('.sl-menu-button')).toHaveCount(0);
    await expect(toggle, `${width}px splash`).toBeVisible();
    await expect(page.locator('header.header .social-icons')).toBeHidden();
    const pageWidth = await html.evaluate((el) => el.scrollWidth);
    expect(pageWidth, `${width}px splash overflow`).toBe(width);

    await html.evaluate((el) => el.setAttribute('data-theme', 'light'));
    await toggle.click();
    await expect(html).toHaveAttribute('data-theme', 'dark');

    // Docs pages keep it in the drawer.
    await page.goto('/getting-started/installation/');
    await expect(toggle, `${width}px docs page`).toBeHidden();
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(toggle).toBeVisible();
  await expect(page.locator('header.header .social-icons')).toBeVisible();
});

test('light-mode accent is the Nebari magenta, not Starlight default blue', async ({
  page,
}) => {
  // Regression: theme.css mapped --sl-color-* under plain :root (0,1,0), which lost
  // to Starlight's :root[data-theme='light'] (0,1,1), so light-mode links rendered
  // Starlight's default blue instead of the Nebari magenta. The fix lists the
  // [data-theme] selectors so the Nebari mapping wins.
  await page.goto('/');
  await page
    .locator('html')
    .evaluate((el) => el.setAttribute('data-theme', 'light'));
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  const link = page.locator('.sl-markdown-content a').first();
  await expect(link).toBeVisible();
  const color = await link.evaluate((el) => getComputedStyle(el).color);
  const nums = (color.match(/[\d.]+/g) || []).map(Number);
  // Chromium returns the accent in its authored space. Nebari magenta is
  // oklch hue ~311 (or rgb red ~149); Starlight's default blue is oklch hue
  // ~264 (or rgb red ~61).
  const isNebariMagenta = /^oklch/i.test(color)
    ? nums[2] > 290 && nums[2] < 340
    : nums[0] > 100;
  expect(
    isNebariMagenta,
    `content link color was ${color}; expected Nebari magenta, not Starlight default blue`,
  ).toBe(true);
});

test('search returns the seeded token', async ({ page }) => {
  await page.goto('/');

  // Open the Pagefind search dialog via the button (Starlight 0.33 uses button[data-open-modal]).
  await page.locator('button[data-open-modal]').first().click();

  // The Pagefind UI renders its input with class pagefind-ui__search-input inside #starlight__search.
  // Fall back to any input inside the dialog if the class is not present.
  const searchInput = page
    .locator('#starlight__search input, dialog input.pagefind-ui__search-input')
    .first();

  await searchInput.waitFor({ state: 'visible', timeout: 10_000 });
  await searchInput.fill('pagefind-probe-token');

  // The probe token lives in the Components reference page; Pagefind surfaces it
  // under that page's title.
  await expect(
    page.locator('#starlight__search .pagefind-ui__result-link').first(),
  ).toBeVisible({
    timeout: 15_000,
  });
});

test('the mobile drawer exposes nav tabs and keeps accessible names', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/guides/deployment/build/');

  await expect(page.locator('.nbr-nav-tabs--header')).toBeHidden();
  // Starlight 0.42 opens the drawer with the popover API: the toggle is a
  // native <button popovertarget>, and the open state lives on the pane.
  await expect(page.locator('.nbr-nav-tabs--drawer')).toBeHidden();
  await page.locator('.sl-menu-button').click();
  await expect(page.locator('#starlight__sidebar:popover-open')).toHaveCount(1);

  const drawerTabs = page.locator('.nbr-nav-tabs--drawer');
  await expect(drawerTabs).toBeVisible();
  await expect(drawerTabs.locator('a[aria-current="page"]')).toHaveCount(1);

  const summaries = page.locator('#starlight__sidebar summary');
  for (let i = 0; i < (await summaries.count()); i++) {
    expect((await summaries.nth(i).innerText()).trim().length).toBeGreaterThan(
      0,
    );
  }
});

test('home and content pages have no serious/critical a11y violations', async ({
  page,
}) => {
  // Cover the splash home plus a component-heavy guide and a table-heavy
  // reference page, so the a11y sweep exercises the full docs layout.
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const [width, height] of [
      [1440, 900],
      [375, 800],
    ]) {
      await page.setViewportSize({ width, height });
      for (const path of [
        '/',
        '/guides/',
        '/guides/authoring-content/',
        '/reference/components/',
        '/reference/kitchen-sink/',
        '/this-page-does-not-exist/',
      ]) {
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute(
          'data-theme',
          colorScheme,
        );
        await page.waitForFunction(() =>
          [...document.querySelectorAll('pre')].every(
            (el) =>
              el.scrollWidth <= el.clientWidth || el.hasAttribute('tabindex'),
          ),
        );
        const pageOverflow = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth,
          client: document.documentElement.clientWidth,
        }));
        expect(
          pageOverflow.scroll,
          `${colorScheme} ${width}px ${path} overflow`,
        ).toBe(pageOverflow.client);
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
          .analyze();
        const serious = results.violations.filter(
          (v) => v.impact === 'serious' || v.impact === 'critical',
        );
        expect(
          serious,
          `${colorScheme} ${width}px ${path}: ${JSON.stringify(
            serious.map((v) => v.id),
          )}`,
        ).toEqual([]);
      }
    }
  }
});

// WCAG 2 overstates the contrast of mid grays on dark backgrounds, so axe passes
// text that is hard to read (#44). APCA models this better: Lc 60 is its minimum
// for content text. https://git.apcacontrast.com/documentation/WhyAPCA
test('muted text in dark mode reaches APCA Lc 60', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [path, selectors] of [
    ['/', ['.card .body p', '.hero .tagline']],
    ['/guides/', ['.nbr-guide-card__copy p', '.nbr-guide-card__meta span']],
    [
      '/guides/authoring-content/',
      [
        '.sidebar-content .group-label .large',
        '.sidebar-content a:not([aria-current]) span',
        '#starlight__on-this-page',
        '.nbr-page-meta span',
      ],
    ],
  ] as const) {
    await page.goto(path);
    for (const selector of selectors) {
      const lc = await page
        .locator(selector)
        .first()
        .evaluate((el) => {
          const ctx = document.createElement('canvas').getContext('2d');
          if (!ctx) return 0;
          // Paint every ancestor background, then the text color, so the canvas
          // resolves oklch and transparency to sRGB.
          const layers: string[] = [];
          for (let n: Element | null = el; n; n = n.parentElement) {
            layers.unshift(getComputedStyle(n).backgroundColor);
          }
          const luminance = (colors: string[]) => {
            for (const color of colors) {
              ctx.fillStyle = color;
              ctx.fillRect(0, 0, 1, 1);
            }
            const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
            const y =
              0.2126729 * (r / 255) ** 2.4 +
              0.7151522 * (g / 255) ** 2.4 +
              0.072175 * (b / 255) ** 2.4;
            // biome-ignore lint/suspicious/noApproximativeNumericConstant: APCA constant, not √2
            return y < 0.022 ? y + (0.022 - y) ** 1.414 : y;
          };
          const bg = luminance(layers);
          const text = luminance([getComputedStyle(el).color]);
          // APCA 0.1.9, light text on a dark background.
          return (text ** 0.62 - bg ** 0.65) * 114 - 2.7;
        });
      expect(lc, `${path} ${selector}`).toBeGreaterThanOrEqual(60);
    }
  }
});

// Nothing in the suite asserted computed type before this: build.test.ts greps class
// names and token mappings, and axe checks contrast. A 13px TOC entry where the design
// binds 14px therefore passed every gate. Size and weight only, never colour — Chromium
// returns colours in their authored space, as the note above explains.
const TYPE_SCALE: Array<{
  selector: string;
  fontSize?: string;
  fontWeight?: string;
}> = [
  { selector: '#starlight__on-this-page', fontSize: '11px', fontWeight: '500' },
  { selector: '.right-sidebar starlight-toc a', fontSize: '14px' },
  {
    selector: '.right-sidebar starlight-toc a[aria-current="true"]',
    fontWeight: '500',
  },
  { selector: '.pagination-links a', fontSize: '12px', fontWeight: '500' },
  { selector: '.pagination-links .link-title', fontSize: '16px' },
  { selector: '.nbr-page-header h1', fontSize: '34px', fontWeight: '700' },
  { selector: '.nbr-page-meta', fontSize: '13px' },
  {
    selector: '.sidebar-content .group-label .large',
    fontSize: '14px',
    fontWeight: '400',
  },
];

test('page chrome renders at the design type scale', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/guides/deployment/build/');

  // starlight-toc marks the current entry client-side on first intersection, so
  // the aria-current row does not exist in the served HTML.
  await expect(
    page.locator('.right-sidebar starlight-toc a[aria-current="true"]'),
  ).toHaveCount(1);

  for (const { selector, fontSize, fontWeight } of TYPE_SCALE) {
    const target = page.locator(selector).first();
    await expect(target, `${selector} is missing`).toBeAttached();
    const actual = await target.evaluate((el) => {
      const style = getComputedStyle(el);
      return { fontSize: style.fontSize, fontWeight: style.fontWeight };
    });
    if (fontSize) {
      expect(actual.fontSize, `${selector} font-size`).toBe(fontSize);
    }
    if (fontWeight) {
      expect(actual.fontWeight, `${selector} font-weight`).toBe(fontWeight);
    }
  }
});

test('wide viewports centre the content panel when a TOC is present', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1896, height: 940 });
  await page.goto('/getting-started/quickstart/');

  const [left, right] = await page.evaluate(() => {
    const panel = document.querySelector('main > .content-panel');
    const container = panel?.querySelector('.sl-container');
    if (!panel || !container) return [NaN, NaN];
    const pr = panel.getBoundingClientRect();
    const cr = container.getBoundingClientRect();
    return [cr.left - pr.left, pr.right - cr.right];
  });
  expect(left).toBeGreaterThan(0);
  expect(Math.abs(left - right)).toBeLessThan(1);
});

test('tables stay in column and scroll locally', async ({ page }) => {
  for (const width of [375, 620, 900]) {
    await page.setViewportSize({ width, height: 800 });

    for (const path of [
      '/reference/configuration/',
      '/reference/kitchen-sink/',
    ]) {
      await page.goto(path);
      await page.waitForFunction(
        () => document.querySelector('.nbr-table-scroll') !== null,
      );
      const layout = await page.evaluate(() => {
        const wrappers = [
          ...document.querySelectorAll<HTMLElement>('.nbr-table-scroll'),
        ];
        return {
          pageWidth: document.documentElement.scrollWidth,
          viewport: document.documentElement.clientWidth,
          wrappers: wrappers.map((wrapper) => {
            const table = wrapper.querySelector('table');
            const row = table?.querySelector('tr');
            return {
              client: wrapper.clientWidth,
              scroll: wrapper.scrollWidth,
              tabIndex: wrapper.tabIndex,
              tableWidth: table?.clientWidth ?? 0,
              rowWidth: row?.getBoundingClientRect().width ?? 0,
            };
          }),
        };
      });
      const label = `${width}px ${path}`;
      expect(layout.pageWidth, label).toBe(layout.viewport);
      expect(
        layout.wrappers.every(
          (wrapper) => wrapper.tableWidth <= wrapper.rowWidth + 2,
        ),
        `${label} table grid must meet its border`,
      ).toBe(true);
      expect(
        layout.wrappers.every((wrapper) =>
          wrapper.scroll > wrapper.client
            ? wrapper.tabIndex === 0
            : wrapper.tabIndex <= 0,
        ),
        `${label} wrapper must be keyboard-reachable when it scrolls`,
      ).toBe(true);
    }
  }
});

test('an unbreakable table value scrolls inside its cell', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/reference/configuration/');
  await page.waitForFunction(
    () => document.querySelector('.nbr-table-cell-scroll') !== null,
  );

  const overflow = await page.evaluate(() => {
    const cell = document.querySelector('.sl-markdown-content td');
    const scroller = cell?.querySelector('.nbr-table-cell-scroll');
    const content = scroller?.querySelector('.nbr-table-cell-content');
    if (!scroller || !content) return null;
    content.textContent = 'x'.repeat(200);
    return {
      pageWidth: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
      cellScroll: scroller.scrollWidth,
      cellClient: scroller.clientWidth,
    };
  });
  expect(overflow).not.toBeNull();
  expect(overflow?.pageWidth).toBe(overflow?.viewport);
  expect((overflow?.cellScroll ?? 0) > (overflow?.cellClient ?? 0)).toBe(true);
});

test('exactly one "Site" nav landmark is exposed at each width', async ({
  page,
}) => {
  for (const [width, height] of [
    [1440, 900],
    [375, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto('/guides/authoring-content/');
    // Below 50rem the only Site nav is the drawer's, inside a popover that is
    // display: none until opened, so open it before counting.
    if (width < 800) await page.locator('.sl-menu-button').click();
    const exposed = await page.evaluate(
      () =>
        [...document.querySelectorAll('nav[aria-label="Site"]')].filter(
          (n) => (n as HTMLElement).offsetParent !== null,
        ).length,
    );
    expect(exposed, `${width}px exposed ${exposed} "Site" navs`).toBe(1);
  }
});

test('the TOC current entry tracks the last heading at the bottom of the page', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/reference/components/');

  const current = page.locator(
    '.right-sidebar starlight-toc a[aria-current="true"]',
  );
  await expect(current).toHaveCount(1);

  await page.evaluate(() => {
    const el = document.scrollingElement ?? document.documentElement;
    el.scrollTop = el.scrollHeight;
  });
  await expect(current).toHaveCount(1);
  await expect(current).toHaveJSProperty('hash', '#guide-cards');

  await page.locator('#card-grids-at-a-glance').evaluate((el) => {
    const nav =
      document.querySelector('header')?.getBoundingClientRect().height ?? 0;
    window.scrollTo(
      0,
      el.getBoundingClientRect().top + window.scrollY - nav - 32,
    );
  });
  await expect(current).toHaveCount(1);
  await expect(current).not.toHaveJSProperty('hash', '#guide-cards');

  await page.evaluate(() => {
    const el = document.scrollingElement ?? document.documentElement;
    el.scrollTop = el.scrollHeight;
  });
  await expect(current).toHaveJSProperty('hash', '#guide-cards');

  await page.locator('#badge-variants').evaluate((el) => {
    const nav =
      document.querySelector('header')?.getBoundingClientRect().height ?? 0;
    window.scrollTo(
      0,
      el.getBoundingClientRect().top + window.scrollY - nav - 32,
    );
  });
  await expect(current).toHaveCount(1);

  await page.evaluate(() => {
    document
      .querySelector('.right-sidebar-panel starlight-toc a[href="#full-docs"]')
      ?.setAttribute('aria-current', 'true');
  });
  await expect(current).toHaveCount(1);
});

test('a page that does not scroll does not force the last TOC entry', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 3000 });
  await page.goto('/guides/deployment/build/');
  const current = page.locator(
    '.right-sidebar starlight-toc a[aria-current="true"]',
  );
  await expect(current).toHaveCount(1);
  await expect(current).toHaveJSProperty('hash', '#_top');
});

test('the mobile TOC label tracks the last heading at the bottom of the page', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/reference/components/');
  await page.evaluate(() => {
    const el = document.scrollingElement ?? document.documentElement;
    el.scrollTop = el.scrollHeight;
  });
  await expect(page.locator('.display-current')).toHaveText('Guide cards');
});

test('guide chips filter the list in place', async ({ page }) => {
  await page.goto('/guides/');
  const visible = page.locator('.nbr-guide-card:visible');
  await expect(visible).toHaveCount(6);
  const url = page.url();

  await page.locator('label[for="gf-getting-started"]').click();
  await expect(visible).toHaveCount(2);
  expect(page.url()).toBe(url);

  await page.locator('label[for="gf-deployment"]').click();
  await expect(visible).toHaveCount(2);

  await page.locator('label[for="gf-all"]').click();
  await expect(visible).toHaveCount(6);
  expect(page.url()).toBe(url);
});

test('search results share one highlight across ↑↓, hover, and the screen reader', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.locator('button[data-open-modal]').first().click();

  const input = page.locator('#starlight__search input').first();
  await input.waitFor({ state: 'visible', timeout: 10_000 });
  await input.focus();
  // The button reads "Cancel" on mobile and "esc" on desktop; both visible
  // labels must appear in the accessible name (WCAG 2.5.3).
  await expect(
    page.locator('site-search button[data-close-modal]'),
  ).toHaveAttribute('aria-label', /Cancel.*esc/);
  await expect(input).toHaveAttribute('aria-describedby', 'nbr-search-keys');

  await input.fill('nebari');
  const links = page.locator('#starlight__search .pagefind-ui__result-link');
  await expect(links.first()).toBeVisible({ timeout: 15_000 });
  const count = await links.count();
  expect(count).toBeGreaterThan(1);
  const highlighted = (i: number) =>
    links.nth(i).evaluate((a) => a.closest('[data-nbr-active]') !== null);

  // From a fresh list ↑ lands on the last row, not the second to last.
  await input.press('ArrowUp');
  expect(await highlighted(count - 1)).toBe(true);
  await expect(page.locator('[data-nbr-active]')).toHaveCount(1);
  await expect(input).toHaveAttribute(
    'aria-activedescendant',
    (await links.nth(count - 1).getAttribute('id')) ?? '',
  );
  await input.press('ArrowDown');
  expect(await highlighted(0)).toBe(true);

  // Hover moves the same highlight rather than painting a second region.
  await links.nth(1).hover();
  expect(await highlighted(1)).toBe(true);
  await expect(page.locator('[data-nbr-active]')).toHaveCount(1);

  // The input stays put while the results drawer scrolls beneath it.
  const drawer = page.locator('#starlight__search .pagefind-ui__drawer');
  expect(await drawer.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(
    true,
  );
  const before = await input.boundingBox();
  await drawer.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  expect((await input.boundingBox())?.y).toBe(before?.y);
  // Scrolled rows stop short of the input instead of running into its edge.
  const drawerBox = await drawer.boundingBox();
  expect(drawerBox?.y ?? 0).toBeGreaterThanOrEqual(
    (before?.y ?? 0) + (before?.height ?? 0) + 12,
  );

  // A long query stops short of the visible esc keycap instead of running
  // under it (the button around it is only a larger hit area).
  const keycap = await page
    .locator('site-search button[data-close-modal] kbd')
    .boundingBox();
  const box = await input.boundingBox();
  const paddingEnd = await input.evaluate((el) =>
    parseFloat(getComputedStyle(el).paddingRight),
  );
  expect((box?.x ?? 0) + (box?.width ?? 0) - paddingEnd).toBeLessThanOrEqual(
    keycap?.x ?? 0,
  );
});

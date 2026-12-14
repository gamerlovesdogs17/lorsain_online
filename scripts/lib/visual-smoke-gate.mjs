/**
 * Pre-screenshot style gate for Phase 10 evidence captures.
 * Fails fast when Turbopack/dev has dropped shell.css (unstyled nav).
 */

/**
 * @param {import('playwright').Page} page
 * @param {{ desktop?: boolean }} [opts]
 */
export async function assertStylesReady(page, opts = {}) {
  const desktop = opts.desktop !== false;
  await page.waitForLoadState("domcontentloaded");
  await page.waitForSelector(".lo-nav-links, .lo-shell", { timeout: 20000 });

  const smoke = await page.evaluate((expectDesktop) => {
    const links = document.querySelector(".lo-nav-links");
    const toggle = document.querySelector(".lo-nav-toggle");
    const main = document.querySelector(".lo-main, main");
    let unparsable = false;
    let cssRuleHint = 0;
    try {
      for (const sheet of document.styleSheets) {
        let rules;
        try {
          rules = sheet.cssRules;
        } catch {
          continue;
        }
        if (!rules) continue;
        cssRuleHint += rules.length;
        for (const r of rules) {
          if (String(r.cssText || "").includes("unparsable")) unparsable = true;
        }
      }
    } catch {
      /* cross-origin sheets ignored */
    }
    return {
      navDisplay: links ? getComputedStyle(links).display : null,
      toggleDisplay: toggle ? getComputedStyle(toggle).display : null,
      mainPadding: main ? getComputedStyle(main).paddingTop : null,
      unparsable,
      cssRuleHint,
      expectDesktop,
    };
  }, desktop);

  if (smoke.unparsable) {
    throw new Error("visual smoke: CSS contains Turbopack /* unparsable */ marker — shell.css not applied");
  }
  if (desktop) {
    if (smoke.navDisplay !== "flex") {
      throw new Error(
        `visual smoke: .lo-nav-links display=${smoke.navDisplay} (expected flex). Recapture aborted — wipe .next / use next start.`,
      );
    }
    if (smoke.toggleDisplay && smoke.toggleDisplay !== "none") {
      throw new Error(
        `visual smoke: .lo-nav-toggle display=${smoke.toggleDisplay} on desktop (expected none)`,
      );
    }
  }
  return smoke;
}

/**
 * Navigate then gate. Use before every certification screenshot.
 * @param {import('playwright').Page} page
 * @param {string} url
 * @param {{ desktop?: boolean, waitUntil?: 'load'|'domcontentloaded'|'networkidle' }} [opts]
 */
export async function gotoStyled(page, url, opts = {}) {
  const waitUntil = opts.waitUntil || "load";
  await page.goto(url, { waitUntil, timeout: 90000 });
  return assertStylesReady(page, { desktop: opts.desktop });
}

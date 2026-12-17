import type { Page } from "playwright-core";

// SSR can render the form before React attaches the input controls.
export async function waitForLoginHydration(page: Page, timeout = 45_000): Promise<void> {
  await page.waitForFunction(() => {
    const node = document.querySelector(".input-group-text");
    return !!node && Object.keys(node).some(key =>
      key.startsWith("__reactProps$") && typeof Reflect.get(node, key)?.onClick === "function"
    );
  }, null, { timeout });
}

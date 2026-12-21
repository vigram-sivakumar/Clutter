// Shared helpers for browser checks that drive the real Storybook preview iframe.

const SAMPLE_PHOTO =
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="260"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8bc1fa"/><stop offset="1" stop-color="#ffb347"/></linearGradient></defs><rect width="200" height="260" fill="url(#g)"/></svg>';

const HOOK = () => {
  // Storybook's channel appears after the preview boots; subscribe as soon as it exists.
  const state = (window.__clutterStory = { done: false, errors: [], missing: false });
  const timer = setInterval(() => {
    const channel = window.__STORYBOOK_ADDONS_CHANNEL__;
    if (!channel) return;
    clearInterval(timer);
    const fail = (type) => (payload) =>
      state.errors.push(`${type}: ${JSON.stringify(payload?.message ?? payload?.title ?? payload).slice(0, 300)}`);
    channel.on('storyRendered', () => { state.done = true; });
    channel.on('storyFinished', () => { state.done = true; });
    channel.on('storyMissing', () => { state.missing = true; state.done = true; });
    for (const type of ['storyErrored', 'storyThrewException', 'playFunctionThrewException', 'unhandledErrorsWhilePlaying'])
      channel.on(type, fail(type));
  }, 5);
};

/** Opens one story, waits until rendering and its play function finished, and returns collected failures. */
export async function openStory(page, id, { theme = 'light' } = {}) {
  const problems = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text().slice(0, 300)}`);
  });
  await page.addInitScript(HOOK);
  // Stories are deterministic and offline: a fixed "today", and a stand-in for Unsplash-hosted pictures.
  await page.clock.setFixedTime(new Date('2026-03-14T12:00:00Z'));
  await page.route(/^https:\/\/(images|plus)\.unsplash\.com\//, (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: SAMPLE_PHOTO })
  );
  await page.goto(`/iframe.html?id=${id}&viewMode=story&globals=theme:${theme}`);
  await page.waitForFunction(() => window.__clutterStory?.done, undefined, { timeout: 20_000 });
  const state = await page.evaluate(() => window.__clutterStory);
  if (state.missing) problems.push(`story ${id} is missing`);
  problems.push(...state.errors);
  // Let layout-driven effects (anchored positioning, fonts) settle before measuring or capturing.
  await page.evaluate(() => document.fonts?.ready);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return problems;
}

/** Every story and docs entry Storybook currently indexes: [{ id, title, name, tags }]. */
export async function storyIndex(request) {
  const response = await request.get('/index.json');
  const { entries } = await response.json();
  return Object.values(entries).filter((entry) => entry.type === 'story');
}

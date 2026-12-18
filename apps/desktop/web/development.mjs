// esbuild's change stream is available only through the development owner.
export function startDevelopmentClient(window) {
  const events = new window.EventSource('/__dev/events');
  events.addEventListener('change', ({ data }) => {
    const { added, removed, updated } = JSON.parse(data);
    if (!added.length && !removed.length &&
        updated.length && updated.every((path) => path.endsWith('.css'))) {
      const stylesheet = window.document.querySelector('link[rel=stylesheet]');
      const replacement = stylesheet.cloneNode();
      replacement.onload = () => stylesheet.remove();
      replacement.onerror = () => replacement.remove();
      stylesheet.after(replacement);
    } else if ([...added, ...removed, ...updated].some((path) => path.endsWith('.js'))) {
      window.__clutterDevQuit();
    }
  });
  let lastRequest = 0;
  const poll = window.setInterval(async () => {
    try {
      const response = await window.fetch('/__dev/command', {
        signal: window.AbortSignal.timeout(2000),
      });
      if (!response.ok) return;
      const command = await response.json();
      if (command.quit > lastRequest) {
        lastRequest = command.quit;
        window.__clutterDevQuit();
      }
    } catch {
      // The watcher can be stopping while the app finishes its close guard.
    }
  }, 500);
  return () => {
    events.close();
    window.clearInterval(poll);
  };
}

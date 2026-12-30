/** The office window stays hidden until the first paint. Chromium starts the
 *  splash ring then, and leaves it on that frame after the window appears.
 *  Playing it again once the page is visible makes the ring turn. */
const spin = document.querySelector<HTMLElement>('#cth-splash .spin');

const play = (): void => {
  if (spin === null) return;
  spin.style.animation = 'none';
  void spin.getBoundingClientRect();
  spin.style.removeProperty('animation');
};

if (document.visibilityState === 'visible') {
  play();
} else {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') play();
  }, { once: true });
}

const timers = new WeakMap();

export function installScrollbars() {
  document.addEventListener('scroll', (event) => {
    const element = event.target;
    if (!(element instanceof HTMLElement)) return;
    element.classList.add('scrolling');
    clearTimeout(timers.get(element));
    timers.set(element, setTimeout(() => element.classList.remove('scrolling'), 550));
  }, { capture: true, passive: true });
}

export function installSeparator(separator, panes) {
  let value = 50;
  function resize(next) {
    const min = Math.max(20, Math.ceil(23000 / Math.max(1, panes.clientWidth)));
    const max = 100 - Math.min(50, min);
    value = Math.min(max, Math.max(100 - max, next));
    panes.style.setProperty('--left', `${value}%`);
    separator.setAttribute('aria-valuenow', String(Math.round(value)));
    separator.setAttribute('aria-valuemin', String(100 - max));
    separator.setAttribute('aria-valuemax', String(max));
    separator.setAttribute('aria-valuetext', `源码 ${Math.round(value)}%，预览 ${100 - Math.round(value)}%`);
  }
  separator.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    separator.focus({ preventScroll: true });
    separator.setPointerCapture(event.pointerId);
    separator.dataset.dragging = '';
    event.preventDefault();
  });
  separator.addEventListener('pointermove', (event) => {
    if (!separator.hasPointerCapture(event.pointerId)) return;
    const rect = panes.getBoundingClientRect();
    resize((event.clientX - rect.left) * 100 / rect.width);
  });
  separator.addEventListener('lostpointercapture', () => { delete separator.dataset.dragging; });
  separator.addEventListener('dblclick', () => resize(50));
  separator.addEventListener('keydown', (event) => {
    const target = { ArrowLeft: value - 3, ArrowRight: value + 3, Home: 0, End: 100, Enter: 50 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    resize(target);
  });
  return () => {
    if (separator.offsetWidth) resize(value);
  };
}

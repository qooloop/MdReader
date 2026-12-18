const preference = 'mdreader.appearance';

export function installAppearance(root, button, paths, onChange, getStorage = () => localStorage) {
  let dark = false;
  try { dark = getStorage().getItem(preference) === 'dark'; } catch {}

  const symbol = button.querySelector('path');
  function update() {
    root.dataset.theme = dark ? 'dark' : 'light';
    symbol.setAttribute('d', dark ? paths.moon : paths.sun);
    button.title = dark ? '切换到浅色' : '切换到深色';
    button.setAttribute('aria-label', button.title);
  }
  update();

  button.addEventListener('click', () => {
    dark = !dark;
    update();
    try { getStorage().setItem(preference, root.dataset.theme); } catch {}
    onChange();
  });
}

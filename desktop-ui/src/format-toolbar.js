import { insertChoices, moreGroups, toolbarGroups } from './format.js';

export function countToolbarTools(sizes, available, buttonWidth, gap, separator) {
  const widths = sizes.flatMap((size, group) => Array.from({ length: size }, (_, i) =>
    buttonWidth + (i ? gap : group ? separator : 0)));
  if (widths.reduce((total, width) => total + width, 0) <= available) return widths.length;
  let used = buttonWidth + separator; // Reserve space for More while any commands are hidden.
  return widths.findIndex((width) => (used += width) > available);
}

export function installFormatToolbar(bar, { icon, allow, run, insert }) {
  const make = (tag, className) => Object.assign(document.createElement(tag), { className });
  const makeButton = (label) => {
    const button = make('button', '');
    button.type = 'button';
    button.title = label;
    button.setAttribute('aria-label', label);
    return button;
  };
  const row = make('div', 'format-tools');
  const moreGroup = make('div', 'format-group');
  const more = makeButton('更多格式');
  more.append(icon('more'));
  moreGroup.append(more);
  const popup = make('div', '');
  popup.id = 'format-menu';
  popup.hidden = true;
  const overflow = make('div', '');
  const palette = make('div', '');
  palette.id = 'format-insert';
  palette.hidden = true;
  const header = make('div', 'format-menu-header');
  const back = makeButton('返回更多格式');
  back.className = 'format-menu-back';
  back.append(icon('left'));
  const paletteName = make('span', '');
  const choices = make('div', 'insert-choices');
  header.append(back, paletteName);
  palette.append(header, choices);
  popup.append(overflow, palette);

  const groups = [];
  const menuGroups = new Map();
  const tools = [];
  let trigger;
  let picker;
  const setExpanded = (button, controls) => {
    button.setAttribute('aria-controls', controls);
    button.setAttribute('aria-expanded', 'false');
  };
  setExpanded(more, popup.id);

  function position() {
    const bounds = bar.getBoundingClientRect();
    const right = trigger.getBoundingClientRect().right - bounds.left;
    const width = popup.getBoundingClientRect().width;
    popup.style.left = `${Math.max(8, Math.min(right - width, bounds.width - width - 8))}px`;
  }
  function focus(button) {
    if (button && !button.disabled) button.focus({ preventScroll: true });
  }
  function resetPicker() {
    picker?.setAttribute('aria-expanded', 'false');
    picker = null;
    palette.hidden = true;
    overflow.hidden = false;
  }
  function close(restoreFocus = false) {
    popup.hidden = true;
    trigger?.setAttribute('aria-expanded', 'false');
    resetPicker();
    if (restoreFocus) focus(trigger);
    trigger = null;
  }
  function open(anchor) {
    trigger = anchor;
    trigger.setAttribute('aria-expanded', 'true');
    popup.hidden = false;
    popup.scrollTop = 0;
    position();
  }
  const visibleButtons = () => [...popup.querySelectorAll('button:enabled')].filter((button) => !button.closest('[hidden]'));
  function showPicker(button, anchor, id, label) {
    if (trigger === anchor && picker === button) return close(true);
    close();
    picker = button;
    picker.setAttribute('aria-expanded', 'true');
    paletteName.textContent = label;
    choices.replaceChildren(...insertChoices[id].map(([character, name]) => {
      const choice = makeButton(name);
      choice.textContent = character;
      choice.addEventListener('click', () => { if (allow()) insert(character); });
      return choice;
    }));
    overflow.hidden = true;
    palette.hidden = false;
    back.hidden = anchor !== more;
    open(anchor);
    focus(choices.firstElementChild);
  }
  back.addEventListener('click', () => {
    const button = picker;
    resetPicker();
    focus(button);
  });

  function addGroup(label, commands) {
    const group = make('div', 'format-group');
    if (!menuGroups.has(label)) {
      const menu = make('div', 'menu-group');
      const heading = make('div', 'menu-heading');
      heading.textContent = label;
      menu.append(heading);
      overflow.append(menu);
      menuGroups.set(label, { menu, entries: [] });
    }
    const { menu, entries } = menuGroups.get(label);
    for (const [id, name, glyph] of commands) {
      const isPicker = Object.hasOwn(insertChoices, id);
      const makeTool = (inMenu) => {
        const button = makeButton(name);
        button.dataset.command = id;
        if (glyph) {
          const symbol = make('span', 'format-glyph');
          symbol.setAttribute('aria-hidden', 'true');
          symbol.textContent = glyph;
          button.append(symbol);
        } else button.append(icon(id));
        if (inMenu) button.append(name);
        if (isPicker) setExpanded(button, inMenu ? palette.id : popup.id);
        button.addEventListener('pointerdown', (event) => event.preventDefault());
        button.addEventListener('click', () => {
          if (!allow()) return;
          if (isPicker) showPicker(button, inMenu ? more : button, id, name);
          else run(id);
        });
        return button;
      };
      const inline = makeTool(false);
      const entry = makeTool(true);
      group.append(inline);
      menu.append(entry);
      tools.push({ id, inline, entry });
      entries.push(entry);
    }
    row.append(group);
    groups.push(group);
  }
  for (const group of toolbarGroups) addGroup('常用格式', group);
  for (const [label, commands] of moreGroups) addGroup(label, commands);
  row.append(moreGroup);
  bar.prepend(row);
  bar.append(popup);

  const sizes = groups.map((group) => group.childElementCount);
  let lastCount = -1;
  new ResizeObserver(([{ contentRect }]) => {
    if (!contentRect.width) return;
    const css = getComputedStyle(groups[1]);
    const px = (value) => parseFloat(value) || 0;
    const separator = px(css.marginInlineStart) + px(css.borderInlineStartWidth) + px(css.paddingInlineStart);
    const count = countToolbarTools(sizes, contentRect.width, px(getComputedStyle(more).width), px(css.columnGap), separator);
    if (count !== lastCount) {
      lastCount = count;
      const active = document.activeElement;
      const hadPopupFocus = popup.contains(active);
      const openedTool = picker || active;
      const relocated = tools.find(({ inline, entry }) => inline === openedTool || entry === openedTool);
      for (const [i, { inline, entry }] of tools.entries()) {
        inline.hidden = i >= count;
        entry.hidden = i < count;
      }
      for (const group of groups) group.hidden = [...group.children].every((button) => button.hidden);
      for (const { menu, entries } of menuGroups.values()) menu.hidden = entries.every((button) => button.hidden);
      moreGroup.hidden = count === tools.length;
      moreGroup.toggleAttribute('data-first', count === 0);
      if (trigger?.closest('[hidden]') || (picker && picker !== trigger && picker.closest('[hidden]')) ||
          (hadPopupFocus && active.closest('[hidden]'))) close();
      if (relocated && (active.closest('[hidden]') || (hadPopupFocus && popup.hidden))) {
        focus(relocated.inline.hidden ? more : relocated.inline);
      } else if (active === more && moreGroup.hidden) {
        focus(tools.at(-1).inline);
      }
    }
    if (trigger) position();
  }).observe(row);

  more.addEventListener('click', () => {
    if (trigger === more) return close(true);
    if (!allow()) return;
    close();
    open(more);
    focus(visibleButtons()[0]);
  });
  popup.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const buttons = visibleButtons();
    const index = buttons.indexOf(document.activeElement);
    const next = event.key === 'ArrowDown' ? index + 1 : index === -1 ? -1 : index - 1;
    focus(buttons[(next + buttons.length) % buttons.length]);
  });
  return {
    close,
    isOpen: () => !popup.hidden,
    dismissOutside: (target) => { if (trigger && !popup.contains(target) && !trigger.contains(target)) close(); },
    update: (disabled) => {
      for (const { id, inline, entry } of tools) {
        if (Object.hasOwn(disabled, id)) inline.disabled = entry.disabled = disabled[id];
      }
    },
  };
}

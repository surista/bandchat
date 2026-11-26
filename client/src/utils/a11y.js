/**
 * Keyboard support for clickable non-button elements.
 *
 * Usage:
 *   <div {...clickableProps(() => open(item))}>…</div>
 *
 * Adds role="button", tabIndex=0, onClick, and an Enter/Space key handler —
 * the pieces a <div onClick> is missing for keyboard and screen-reader users.
 * Prefer a real <button> where the markup allows it; this is for elements
 * that can't easily become one (rows containing other interactive controls,
 * images, table rows).
 *
 * Key presses that originate on a nested control (a button or link inside
 * the row) are ignored so they keep their own behaviour.
 */
export function onActivateKey(handler) {
  return (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    handler(e);
  };
}

export function clickableProps(handler, { role = 'button' } = {}) {
  return {
    role,
    tabIndex: 0,
    onClick: handler,
    onKeyDown: onActivateKey(handler),
  };
}

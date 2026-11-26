import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useEscapeToClose } from '../../hooks/useModalStack';

/**
 * Reusable context menu component.
 * Portal-rendered with frosted backdrop, auto-positions within viewport.
 *
 * @param {Object} props
 * @param {boolean} props.isOpen
 * @param {{x: number, y: number}} props.position - Screen coordinates
 * @param {function} props.onClose
 * @param {Array<{label: string, icon?: string, onClick: function, variant?: string, show?: boolean}>} props.items
 */
function ContextMenu({ isOpen, position, onClose, items }) {
  const menuRef = useRef(null);
  const [adjustedPos, setAdjustedPos] = useState(position);
  const [activeIndex, setActiveIndex] = useState(-1);
  // Filter to only visible items (memoized to avoid recreating on every render)
  const visibleItems = useMemo(
    () => items.filter(item => item.show !== false),
    [items]
  );

  // Reset position when it changes to avoid stale flash
  useEffect(() => {
    setAdjustedPos(position);
  }, [position]);

  // Auto-position within viewport after render
  useEffect(() => {
    if (!isOpen || !menuRef.current) return;

    const menu = menuRef.current;
    const rect = menu.getBoundingClientRect();
    const padding = 8;

    let x = position.x;
    let y = position.y;

    if (x + rect.width > window.innerWidth - padding) {
      x = window.innerWidth - rect.width - padding;
    }
    if (y + rect.height > window.innerHeight - padding) {
      y = window.innerHeight - rect.height - padding;
    }
    if (x < padding) x = padding;
    if (y < padding) y = padding;

    setAdjustedPos({ x, y });
  }, [isOpen, position]);

  // Lock body scroll while open
  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add('context-menu-open');
    return () => document.body.classList.remove('context-menu-open');
  }, [isOpen]);

  const getMenuItems = useCallback(
    () => Array.from(menuRef.current?.querySelectorAll('[role="menuitem"]') || []),
    []
  );

  // Escape closes — via the shared overlay stack so a menu opened over a
  // modal closes only the menu.
  useEscapeToClose(isOpen, onClose);

  // Keyboard navigation: roving DOM focus (not just a highlight class), so
  // screen readers announce the item and Enter/Space activate it natively.
  const handleKeyDown = useCallback((e) => {
    if (!isOpen) return;
    const menuItems = getMenuItems();
    if (menuItems.length === 0) return;
    const current = menuItems.indexOf(document.activeElement);
    let next = null;

    switch (e.key) {
      case 'ArrowDown':
        next = current < 0 ? 0 : (current + 1) % menuItems.length;
        break;
      case 'ArrowUp':
        next = current < 0 ? menuItems.length - 1 : (current - 1 + menuItems.length) % menuItems.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = menuItems.length - 1;
        break;
      case 'Tab':
        // Keep focus inside the menu while it is open
        next = e.shiftKey
          ? (current <= 0 ? menuItems.length - 1 : current - 1)
          : (current + 1) % menuItems.length;
        break;
      default:
        return;
    }
    e.preventDefault();
    menuItems[next]?.focus({ preventScroll: true });
  }, [isOpen, getMenuItems]);

  useEffect(() => {
    if (!isOpen) return;
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleKeyDown]);

  // Reset active index when menu opens
  useEffect(() => {
    if (isOpen) setActiveIndex(-1);
  }, [isOpen]);

  // Move focus into the menu on open and restore it on close.
  useEffect(() => {
    if (!isOpen) return;
    const previouslyFocused = document.activeElement;
    // On touch devices the menu is opened by long-press; pulling focus off a
    // focused text input there would dismiss the on-screen keyboard. Arrow
    // keys still move real focus if a keyboard is attached.
    const coarsePointer = typeof window.matchMedia === 'function'
      && window.matchMedia('(pointer: coarse)').matches;
    if (!coarsePointer) {
      getMenuItems()[0]?.focus({ preventScroll: true });
    }
    return () => {
      // Restore only if focus was left stranded by the menu unmounting —
      // never steal it back from where the chosen action sent it (an edit
      // textarea, the reply input, a dialog).
      const active = document.activeElement;
      if (!active || active === document.body) {
        previouslyFocused?.focus?.({ preventScroll: true });
      }
    };
  }, [isOpen, getMenuItems]);

  if (!isOpen) return null;

  const firstItemIndex = visibleItems.findIndex(item => !item.divider);

  return createPortal(
    <div
      className="context-menu-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onTouchEnd={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div
        ref={menuRef}
        className="context-menu"
        style={{ left: adjustedPos.x, top: adjustedPos.y }}
        role="menu"
      >
        {visibleItems.map((item, index) => {
          if (item.divider) {
            return <div key={`divider-${index}`} className="context-menu-divider" role="separator" />;
          }

          const isDanger = item.variant === 'danger';

          return (
            <button
              key={`${item.label}-${index}`}
              role="menuitem"
              type="button"
              tabIndex={index === activeIndex || (activeIndex === -1 && index === firstItemIndex) ? 0 : -1}
              onFocus={() => setActiveIndex(index)}
              className={`context-menu-item ${isDanger ? 'context-menu-item--danger' : ''} ${index === activeIndex ? 'context-menu-item--active' : ''}`}
              onClick={() => {
                item.onClick();
                onClose();
              }}
            >
              {item.icon && <span className="context-menu-item-icon">{item.icon}</span>}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>,
    document.body
  );
}

export default ContextMenu;

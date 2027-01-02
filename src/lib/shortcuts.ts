import { isMacPlatform } from './platform';
export { isMacPlatform };
export const DEFAULT_SHORTCUTS = {
  quickCapture: 'Alt+N',
  toggleMode: 'Alt+M',
} as const;

export interface KeyEventLike {
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

const MODIFIER_CODES = new Set([
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
]);

const SPECIAL_CODE_MAP: Record<string, string> = {
  Space: 'Space',
  Enter: 'Enter',
  Escape: 'Escape',
  Backspace: 'Backspace',
  Tab: 'Tab',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  Minus: 'Minus',
  Equal: 'Equal',
  BracketLeft: 'BracketLeft',
  BracketRight: 'BracketRight',
  Backslash: 'Backslash',
  Semicolon: 'Semicolon',
  Quote: 'Quote',
  Comma: 'Comma',
  Period: 'Period',
  Slash: 'Slash',
  Backquote: 'Backquote',
};

const SPECIAL_KEY_ALIAS_MAP: Record<string, string> = {
  ' ': 'Space',
  space: 'Space',
  spacebar: 'Space',
  esc: 'Escape',
  escape: 'Escape',
  enter: 'Enter',
  return: 'Enter',
  backspace: 'Backspace',
  tab: 'Tab',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
  minus: 'Minus',
  '-': 'Minus',
  equal: 'Equal',
  '=': 'Equal',
  bracketleft: 'BracketLeft',
  '[': 'BracketLeft',
  bracketright: 'BracketRight',
  ']': 'BracketRight',
  backslash: 'Backslash',
  '\\': 'Backslash',
  semicolon: 'Semicolon',
  ';': 'Semicolon',
  quote: 'Quote',
  "'": 'Quote',
  comma: 'Comma',
  ',': 'Comma',
  period: 'Period',
  '.': 'Period',
  slash: 'Slash',
  '/': 'Slash',
  backquote: 'Backquote',
  '`': 'Backquote',
};

function mapCodeToKeyToken(code: string): string | null {
  if (MODIFIER_CODES.has(code)) return null;
  if (/^Key[A-Z]$/.test(code)) return code;
  if (/^Digit[0-9]$/.test(code)) return code;
  if (/^F([1-9]|1[0-2])$/.test(code)) return code;
  return SPECIAL_CODE_MAP[code] ?? null;
}

function mapKeyNameToToken(key: string | undefined): string | null {
  if (!key) return null;
  if (key.length === 1 && /[a-zA-Z]/.test(key)) {
    return `Key${key.toUpperCase()}`;
  }
  if (key.length === 1 && /[0-9]/.test(key)) {
    return `Digit${key}`;
  }
  const fMatch = /^f([1-9]|1[0-2])$/i.exec(key);
  if (fMatch) {
    return `F${fMatch[1]}`;
  }
  const lower = key.toLowerCase();
  if (SPECIAL_KEY_ALIAS_MAP[lower]) {
    return SPECIAL_KEY_ALIAS_MAP[lower];
  }
  return mapCodeToKeyToken(key);
}

export function eventToShortcutString(e: KeyEventLike): string | null {
  if (!e.metaKey && !e.ctrlKey && !e.altKey) {
    return null;
  }

  const keyToken = mapCodeToKeyToken(e.code);
  if (!keyToken) return null;

  const parts: string[] = [];
  if (e.metaKey) parts.push('Super');
  if (e.ctrlKey) parts.push('Control');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  parts.push(keyToken);

  return parts.join('+');
}

export function normalizeShortcutString(
  shortcut: string,
  options?: { isMac?: boolean },
): string {
  if (!shortcut) return '';
  const isMac = options?.isMac ?? isMacPlatform();
  let hasSuper = false;
  let hasControl = false;
  let hasAlt = false;
  let hasShift = false;
  let keyToken = '';

  const rawParts = shortcut
    .split('+')
    .map((raw) => raw.trim())
    .filter(Boolean);

  for (const part of rawParts) {
    const lower = part.toLowerCase();
    if (lower === 'super' || lower === 'command' || lower === 'cmd' || lower === 'meta') {
      hasSuper = true;
    } else if (lower === 'control' || lower === 'ctrl') {
      hasControl = true;
    } else if (lower === 'alt' || lower === 'option' || lower === 'opt') {
      hasAlt = true;
    } else if (lower === 'shift') {
      hasShift = true;
    } else if (lower === 'mod' || lower === 'commandorcontrol') {
      if (isMac) hasSuper = true;
      else hasControl = true;
    } else {
      keyToken = mapKeyNameToToken(part) ?? part;
    }
  }

  if (!keyToken) return '';
  const parts: string[] = [];
  if (hasSuper) parts.push('Super');
  if (hasControl) parts.push('Control');
  if (hasAlt) parts.push('Alt');
  if (hasShift) parts.push('Shift');
  parts.push(keyToken);
  return parts.join('+');
}

export function matchesShortcutEvent(
  e: KeyEventLike & { key?: string },
  shortcut: string,
  options?: { isMac?: boolean },
): boolean {
  const target = normalizeShortcutString(shortcut, options);
  if (!target) return false;

  // Bare Escape shortcut matching without modifiers
  if (target === 'Escape') {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false;
    return e.code === 'Escape' || e.key === 'Escape';
  }

  let actual = eventToShortcutString(e);
  if (!actual && (!e.code || e.code === '') && e.key) {
    if (!e.metaKey && !e.ctrlKey && !e.altKey) return false;
    const keyToken = mapKeyNameToToken(e.key);
    if (!keyToken) return false;
    const parts: string[] = [];
    if (e.metaKey) parts.push('Super');
    if (e.ctrlKey) parts.push('Control');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    parts.push(keyToken);
    actual = parts.join('+');
  }
  if (!actual) return false;

  return normalizeShortcutString(actual, options) === target;
}

export function formatShortcutKeycaps(
  shortcut: string,
  options?: { isMac?: boolean },
): string[] {
  if (!shortcut) return [];
  const isMac = options?.isMac ?? isMacPlatform();
  const normalized = normalizeShortcutString(shortcut, { isMac });
  const source = normalized || shortcut;

  return source
    .split('+')
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (lower === 'super' || lower === 'command' || lower === 'cmd' || lower === 'meta') {
        return isMac ? '⌘' : 'Win';
      }
      if (lower === 'mod' || lower === 'commandorcontrol') {
        return isMac ? '⌘' : 'Ctrl';
      }
      if (lower === 'alt' || lower === 'option' || lower === 'opt') {
        return isMac ? '⌥' : 'Alt';
      }
      if (lower === 'control' || lower === 'ctrl') {
        return isMac ? '⌃' : 'Ctrl';
      }
      if (lower === 'shift') {
        return isMac ? '⇧' : 'Shift';
      }
      if (lower === 'space') return 'Space';
      if (lower === 'escape' || lower === 'esc') return 'Esc';
      if (part.startsWith('Key')) return part.slice(3);
      if (part.startsWith('Digit')) return part.slice(5);
      return part;
    });
}

export function formatShortcutDisplay(
  shortcut: string,
  options?: { compact?: boolean; isMac?: boolean },
): string {
  if (!shortcut) return '';
  const isMac = options?.isMac ?? isMacPlatform();
  const parts = formatShortcutKeycaps(shortcut, { isMac });
  return isMac ? parts.join('') : parts.join(options?.compact ? '+' : ' + ');
}

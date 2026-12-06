export const DEFAULT_SHORTCUTS = {
  quickCapture: 'Alt+Space',
  clickThrough: 'Alt+L',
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

function mapCodeToKeyToken(code: string): string | null {
  if (MODIFIER_CODES.has(code)) return null;
  if (/^Key[A-Z]$/.test(code)) return code;
  if (/^Digit[0-9]$/.test(code)) return code;
  if (/^F([1-9]|1[0-2])$/.test(code)) return code;
  return SPECIAL_CODE_MAP[code] ?? null;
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

export function formatShortcutDisplay(shortcut: string): string {
  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform);
  return shortcut
    .split('+')
    .map((part) => {
      if (part === 'Super') return isMac ? 'Cmd' : 'Win';
      if (part === 'Control') return 'Ctrl';
      if (part.startsWith('Key')) return part.slice(3);
      if (part.startsWith('Digit')) return part.slice(5);
      return part;
    })
    .join(' + ');
}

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

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

export function formatShortcutDisplay(shortcut: string, options?: { compact?: boolean }): string {
  if (!shortcut) return '';
  const isMac = isMacPlatform();
  const parts = shortcut
    .split('+')
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((part) => {
      if (part === 'Super' || part === 'Command' || part === 'Cmd' || part === 'Meta') {
        return isMac ? '⌘' : 'Win';
      }
      if (part === 'Alt' || part === 'Option') {
        return isMac ? '⌥' : 'Alt';
      }
      if (part === 'Control' || part === 'Ctrl') {
        return isMac ? '⌃' : 'Ctrl';
      }
      if (part === 'Shift') {
        return isMac ? '⇧' : 'Shift';
      }
      if (part === 'Space') return 'Space';
      if (part.startsWith('Key')) return part.slice(3);
      if (part.startsWith('Digit')) return part.slice(5);
      return part;
    });
  return isMac ? parts.join('') : parts.join(options?.compact ? '+' : ' + ');
}

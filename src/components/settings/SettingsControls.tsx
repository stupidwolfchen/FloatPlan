import React from 'react';
import { Check } from 'lucide-react';

export const GlassToggle: React.FC<{
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  ariaLabel?: string;
}> = ({ checked, disabled, onChange, ariaLabel }) => {
  const visuallyOn = checked && !disabled;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex min-h-[28px] min-w-[40px] shrink-0 items-center justify-center rounded-full ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <span
        className="relative inline-flex h-5 w-9 items-center rounded-full border transition-colors"
        style={{
          borderColor: visuallyOn ? 'var(--fp-accent-border)' : 'var(--fp-border-strong)',
          backgroundColor: visuallyOn ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
        }}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
            checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
          }`}
          style={{
            backgroundColor: visuallyOn ? 'var(--fp-accent)' : 'var(--fp-text-3)',
            boxShadow: visuallyOn ? '0 0 6px var(--fp-accent-border)' : 'none',
          }}
        />
      </span>
    </button>
  );
};

export const GlassCheckbox: React.FC<{
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  label?: string;
}> = ({ checked, disabled, onChange, label }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`inline-flex min-h-[28px] min-w-[28px] items-center justify-center shrink-0 rounded-md ${
      disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
    }`}
  >
    <span
      className="w-4 h-4 rounded-[5px] border flex items-center justify-center transition-colors"
      style={{
        backgroundColor: checked ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
        borderColor: checked ? 'var(--fp-accent-border)' : 'var(--fp-border-strong)',
      }}
    >
      {checked && <Check className="w-2.5 h-2.5" style={{ color: 'var(--fp-accent)' }} />}
    </span>
  </button>
);

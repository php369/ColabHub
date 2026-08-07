import { FloatingInput } from './fields';
import { splitMaskPrefix, isSimpleMask, charMatchesMaskPosition } from '../../../utils/idFormatMask';

interface MaskedIdInputProps {
  label: string;
  mask: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  autoFocus?: boolean;
  className?: string;
}

/**
 * A student/faculty ID input driven by the institute's mask (see
 * utils/idFormatMask.ts). Two shapes:
 *  - "Simple" mask (a literal prefix followed only by placeholders, e.g.
 *    "AP###########" — the common case): renders as a prefix-badged
 *    FloatingInput, filtering each keystroke against that position's
 *    character class, matching the pre-mask input's UX exactly.
 *  - Anything with literals elsewhere too (e.g. "20##-CS-###"): falls back
 *    to a plain validated free-text field with the mask shown as a format
 *    hint — still fully correct (the mask's derived regex is the actual
 *    validation, on blur/submit), just without per-character auto-locking.
 */
export function MaskedIdInput({ label, mask, value, onChange, error, autoFocus, className }: MaskedIdInputProps) {
  const { prefix, body } = splitMaskPrefix(mask);

  if (isSimpleMask(mask)) {
    const bodyValue = value.startsWith(prefix) ? value.slice(prefix.length) : value;
    return (
      <FloatingInput
        label={label}
        prefix={prefix || undefined}
        autoFocus={autoFocus}
        inputMode="text"
        value={bodyValue}
        onChange={(e) => {
          const raw = e.target.value.toUpperCase();
          let filtered = '';
          for (let i = 0; i < raw.length && filtered.length < body.length; i++) {
            if (charMatchesMaskPosition(body, filtered.length, raw[i])) filtered += raw[i];
          }
          onChange(prefix + filtered);
        }}
        className={className}
        error={error}
      />
    );
  }

  return (
    <div>
      <FloatingInput
        label={label}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value.toUpperCase().slice(0, mask.length))}
        className={className}
        error={error}
      />
      <p className="mt-1 pl-1 text-[11px] font-medium text-[#A8A094]">Format: {mask}</p>
    </div>
  );
}

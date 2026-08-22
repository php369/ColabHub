import { FloatingInput } from './fields';
import { splitMaskPrefix, isSimpleMask, expandBodySlots, charMatchesClass, computeMaxLength } from '../../../utils/idFormatMask';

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
 *  - "Simple" mask (a literal prefix followed only by placeholders, with at
 *    most a trailing quantifier for a variable-length run — e.g.
 *    "AP###########" or "AP#{8,9}"): renders as a prefix-badged
 *    FloatingInput, filtering each keystroke against that position's
 *    character class, matching the pre-mask input's UX exactly. A
 *    variable-length tail just means fewer max-length slots are mandatory —
 *    the derived regex (checked on blur/submit, not per keystroke) is what
 *    actually enforces the min.
 *  - Anything with literals elsewhere too (e.g. "20##-CS-###"), or a
 *    quantifier that isn't the mask's last token: falls back to a plain
 *    validated free-text field with the mask shown as a format hint — still
 *    fully correct (the mask's derived regex is the actual validation, on
 *    blur/submit), just without per-character auto-locking.
 */
export function MaskedIdInput({ label, mask, value, onChange, error, autoFocus, className }: MaskedIdInputProps) {
  const { prefix, body } = splitMaskPrefix(mask);

  if (isSimpleMask(mask)) {
    const slots = expandBodySlots(body);
    const bodyValue = value.startsWith(prefix) ? value.slice(prefix.length) : value;
    return (
      <div>
        <FloatingInput
          label={label}
          prefix={prefix || undefined}
          autoFocus={autoFocus}
          inputMode="text"
          value={bodyValue}
          onChange={(e) => {
            const raw = e.target.value.toUpperCase();
            let filtered = '';
            for (let i = 0; i < raw.length && filtered.length < slots.length; i++) {
              if (charMatchesClass(slots[filtered.length], raw[i])) filtered += raw[i];
            }
            onChange(prefix + filtered);
          }}
          className={className}
          error={error}
        />
        <p className="mt-1 pl-1 text-[11px] font-medium text-[#A8A094]">
          Enter exactly as on your ID card. Format: {mask}
        </p>
      </div>
    );
  }

  const maxLength = computeMaxLength(mask);
  return (
    <div>
      <FloatingInput
        label={label}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value.toUpperCase().slice(0, maxLength))}
        className={className}
        error={error}
      />
      <p className="mt-1 pl-1 text-[11px] font-medium text-[#A8A094]">Format: {mask}</p>
    </div>
  );
}

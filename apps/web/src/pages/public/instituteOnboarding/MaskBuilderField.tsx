import { FloatingInput, FieldError } from '../../../components/modals/onboarding/fields';
import { buildIdFormatPattern } from '../../../utils/idFormatMask';

interface MaskBuilderFieldProps {
  title: string;
  mask: string;
  example: string;
  onMaskChange: (value: string) => void;
  onExampleChange: (value: string) => void;
  onMaskBlur?: () => void;
  onExampleBlur?: () => void;
  maskError?: string;
  exampleError?: string;
}

const LEGEND: Array<{ symbol: string; meaning: string }> = [
  { symbol: '#', meaning: 'any digit' },
  { symbol: '@', meaning: 'any letter' },
  { symbol: '*', meaning: 'digit or letter' },
  { symbol: '{6,7}', meaning: 'variable count — put right after #/@/*' },
];

/**
 * Lets the point of contact describe their institution's ID format as a
 * small template (mask) rather than assuming "prefix + N digits" — real IDs
 * interleave letters and digits in any order (leading digits, a letter block
 * in the middle, a literal separator like a hyphen, etc.), which a mask
 * expresses directly: type the format exactly as it looks, using #/@/* for
 * the parts that vary. The example field cross-validates live against the
 * mask being typed, so a self-inconsistent format is caught before submit.
 */
export function MaskBuilderField({ title, mask, example, onMaskChange, onExampleChange, onMaskBlur, onExampleBlur, maskError, exampleError }: MaskBuilderFieldProps) {
  const derivedPattern = mask ? buildIdFormatPattern(mask) : null;
  const exampleMatches = derivedPattern && example ? new RegExp(derivedPattern).test(example) : null;

  return (
    <div className="space-y-3 rounded-xl border border-[#E7E0D4] bg-white p-4 shadow-[0_1px_2px_rgba(28,54,65,0.04)]">
      <div>
        <p className="text-sm font-bold text-[#2E2A26]">{title}</p>
        <p className="mt-0.5 text-[12px] text-[#7A736A]">
          Type it exactly as it looks, swapping the parts that change per person for a symbol:
        </p>
        <div className="mt-2 flex flex-wrap gap-3">
          {LEGEND.map(({ symbol, meaning }) => (
            <span key={symbol} className="inline-flex items-center gap-1.5 rounded-full bg-[#F9F6EF] px-2.5 py-1 text-[11px] font-semibold text-[#7A736A]">
              <span className="flex h-4 min-w-[16px] items-center justify-center rounded bg-[#B85C38]/10 px-1 font-mono text-[11px] font-bold text-[#B85C38]">{symbol}</span>
              {meaning}
            </span>
          ))}
        </div>
      </div>

      <FloatingInput
        label="Format"
        value={mask}
        onChange={(e) => onMaskChange(e.target.value.toUpperCase())}
        onBlur={onMaskBlur}
        className="font-mono tracking-wide"
        error={maskError}
      />

      <div>
        <FloatingInput
          label="A real example matching that format"
          value={example}
          onChange={(e) => onExampleChange(e.target.value.toUpperCase())}
          onBlur={onExampleBlur}
          error={exampleError}
        />
        {mask && example && exampleMatches !== null && (
          <p className={`mt-1 pl-1 text-[11px] font-semibold ${exampleMatches ? 'text-emerald-700' : 'text-[#BE4D3A]'}`}>
            {exampleMatches ? 'Matches the format above ✓' : 'Doesn\'t match the format above yet'}
          </p>
        )}
      </div>

      <p className="text-[11px] text-[#A8A094]">
        e.g. <span className="font-mono">AP###########</span> for "AP" followed by 11 digits,{' '}
        <span className="font-mono">##@@####@</span> for digits, then two letters, then more digits and a letter, or{' '}
        <span className="font-mono">AP#{'{8,9}'}</span> for "AP" followed by 8 or 9 digits (not always the same length).
      </p>
    </div>
  );
}

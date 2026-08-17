import { useRef, useState } from 'react';
import { Asterisk, CaseSensitive, Hash, Plus, Type, X, ArrowLeftRight, CheckCircle2, AlertCircle, type LucideIcon } from 'lucide-react';
import { FloatingInput, FieldError } from '../../../components/modals/onboarding/fields';
import { cn } from '../../../lib/utils';
import {
  buildIdFormatPattern,
  describeMaskTokens,
  parseMaskToTokens,
  tokensToMask,
  type MaskToken,
  type MaskTokenType,
} from '../../../utils/idFormatMask';
import { IdFormatExamplesPopover } from './IdFormatExamplesPopover';

interface MaskBuilderFieldProps {
  title: string;
  exampleVariant: 'student' | 'faculty';
  mask: string;
  example: string;
  onMaskChange: (value: string) => void;
  onExampleChange: (value: string) => void;
  onMaskBlur?: () => void;
  onExampleBlur?: () => void;
  maskError?: string;
  exampleError?: string;
}

interface Chip extends MaskToken {
  id: string;
}

// Mirrors the server's idFormatInputSchema mask max(30) in apps/api/src/routes/institutes.ts.
const MASK_LENGTH_LIMIT = 30;
const CHIP_LENGTH_MIN = 1;
const CHIP_LENGTH_MAX = 20;
const clampChipLength = (n: number) => Math.min(CHIP_LENGTH_MAX, Math.max(CHIP_LENGTH_MIN, Number.isFinite(n) ? Math.trunc(n) : CHIP_LENGTH_MIN));

const BLOCK_META: Record<MaskTokenType, { icon: LucideIcon; label: string }> = {
  text: { icon: Type, label: 'Fixed text' },
  digits: { icon: Hash, label: 'Digits' },
  letters: { icon: CaseSensitive, label: 'Letters' },
  any: { icon: Asterisk, label: 'Any character' },
};
const BLOCK_TYPES: MaskTokenType[] = ['text', 'digits', 'letters', 'any'];

// Hides the native spin buttons (Chrome/Firefox both reserve internal width for them,
// which clips a 2-digit value in a narrow box) — same technique as NumericStepper.tsx.
const CHIP_NUMBER_INPUT_CLASS =
  'w-9 rounded border border-[#E7E0D4] bg-white px-1 py-0.5 text-center font-mono text-[11px] text-[#2E2A26] outline-none focus:border-[#B85C38] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

/**
 * Lets the point of contact build their institution's ID format visually —
 * add blocks for the parts that are fixed text vs. digits/letters/either —
 * instead of typing mask syntax (#/@/* plus a {min,max} quantifier) by hand.
 * Still emits the same mask string idFormatMask.ts/buildIdFormatPattern
 * already understands (and the backend independently re-derives), so nothing
 * downstream — submit payload, server validation, MaskedIdInput — changes;
 * this only changes how the mask gets authored.
 */
export function MaskBuilderField({ title, exampleVariant, mask, example, onMaskChange, onExampleChange, onMaskBlur, onExampleBlur, maskError, exampleError }: MaskBuilderFieldProps) {
  const idRef = useRef(0);
  const nextId = () => `c${idRef.current++}`;
  const [tokens, setTokens] = useState<Chip[]>(() => parseMaskToTokens(mask).map((t) => ({ ...t, id: nextId() })));

  const derivedPattern = mask ? buildIdFormatPattern(mask) : null;
  const exampleMatches = derivedPattern && example ? new RegExp(derivedPattern).test(example) : null;
  const atLengthLimit = mask.length >= MASK_LENGTH_LIMIT;

  const applyTokens = (next: Chip[]) => {
    setTokens(next);
    onMaskChange(tokensToMask(next));
    onMaskBlur?.();
  };

  const applyExample = (nextMask: string, nextExample: string) => {
    setTokens(parseMaskToTokens(nextMask).map((t) => ({ ...t, id: nextId() })));
    onMaskChange(nextMask);
    onExampleChange(nextExample);
    onMaskBlur?.();
    onExampleBlur?.();
  };

  const addToken = (type: MaskTokenType) => {
    const token: Chip = type === 'text' ? { id: nextId(), type, text: '' } : { id: nextId(), type, length: 1 };
    applyTokens([...tokens, token]);
  };

  const removeToken = (id: string) => applyTokens(tokens.filter((t) => t.id !== id));

  const updateToken = (id: string, updates: Partial<MaskToken>) => {
    applyTokens(tokens.map((t) => {
      if (t.id !== id) return t;
      const next: Chip = { ...t, ...updates };
      if (next.minLength !== undefined && next.maxLength !== undefined && next.maxLength <= next.minLength) {
        next.maxLength = next.minLength + 1;
      }
      return next;
    }));
  };

  const toggleVariable = (token: Chip) => {
    if (token.minLength !== undefined) {
      updateToken(token.id, { length: token.minLength, minLength: undefined, maxLength: undefined });
    } else {
      const base = token.length ?? 1;
      updateToken(token.id, { length: undefined, minLength: base, maxLength: base + 1 });
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-[#E7E0D4] bg-white p-4 shadow-[0_1px_2px_rgba(28,54,65,0.04)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-[#2E2A26]">{title}</p>
          <p className="mt-0.5 text-[12px] text-[#7A736A]">
            Add a block for each part of the ID — fixed text, digits, letters, or either.
          </p>
        </div>
        <IdFormatExamplesPopover variant={exampleVariant} onApply={applyExample} />
      </div>

      <div className="flex min-h-[64px] flex-wrap items-center gap-2 rounded-xl border border-[#E7E0D4] bg-[#F3EFE8] p-3">
        {tokens.length === 0 && (
          <p className="text-[12px] italic text-[#A8A094]">No blocks yet — add one below to start building the format.</p>
        )}
        {tokens.map((token) => (
          <TokenChip
            key={token.id}
            token={token}
            onChange={(u) => updateToken(token.id, u)}
            onToggleVariable={() => toggleVariable(token)}
            onRemove={() => removeToken(token.id)}
          />
        ))}
      </div>

      <FieldError message={maskError} />

      {tokens.length > 0 && (
        <div className="space-y-1 rounded-lg bg-[#F9F6EF] px-3 py-2">
          <p className="text-[11px] text-[#7A736A]">
            <span className="font-bold text-[#2E2A26]">Reads as: </span>
            {describeMaskTokens(tokens) || '—'}
          </p>
          <p className="truncate font-mono text-[10.5px] text-[#A8A094]" title={derivedPattern ?? ''}>
            Pattern: {derivedPattern ?? '—'} · {mask.length}/{MASK_LENGTH_LIMIT} chars
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {BLOCK_TYPES.map((type) => {
          const { icon: Icon, label } = BLOCK_META[type];
          return (
            <button
              key={type}
              type="button"
              onClick={() => addToken(type)}
              disabled={atLengthLimit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E0D4] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#7A736A] transition-colors hover:border-[#B85C38] hover:text-[#B85C38] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-[#E7E0D4] disabled:hover:text-[#7A736A]"
            >
              <Plus className="h-3.5 w-3.5" /> {label}
            </button>
          );
        })}
      </div>
      {atLengthLimit && (
        <p className="text-[11px] font-semibold text-[#BE4D3A]">Format is at the {MASK_LENGTH_LIMIT}-character limit.</p>
      )}

      <div>
        <FloatingInput
          label="A real example matching that format"
          value={example}
          onChange={(e) => onExampleChange(e.target.value.toUpperCase())}
          onBlur={onExampleBlur}
          error={exampleError}
        />
        {mask && example && exampleMatches !== null && !exampleError && (
          exampleMatches ? (
            <p className="mt-1.5 flex items-center gap-1 pl-1 text-[11px] font-semibold text-emerald-700">
              <CheckCircle2 className="h-3 w-3" /> Matches the format above
            </p>
          ) : (
            <p className="mt-1.5 flex items-center gap-1 pl-1 text-[11px] font-semibold text-[#BE4D3A]">
              <AlertCircle className="h-3 w-3" /> Doesn't match the format above yet
            </p>
          )
        )}
      </div>
    </div>
  );
}

function TokenChip({ token, onChange, onToggleVariable, onRemove }: {
  token: Chip;
  onChange: (updates: Partial<MaskToken>) => void;
  onToggleVariable: () => void;
  onRemove: () => void;
}) {
  const { icon: Icon } = BLOCK_META[token.type];
  const isVariable = token.minLength !== undefined;
  const accentClass = token.type === 'text' ? 'text-[#7A736A]' : 'text-[#B85C38]';

  return (
    <div className="flex items-center gap-1.5 rounded-lg border border-[#E7E0D4] bg-white px-2 py-1.5 text-xs shadow-[0_1px_2px_rgba(28,54,65,0.04)]">
      <Icon className={cn('h-3.5 w-3.5 shrink-0', accentClass)} />

      {token.type === 'text' ? (
        <input
          value={token.text ?? ''}
          onChange={(e) => onChange({ text: e.target.value.replace(/[#@*\s]/g, '') })}
          placeholder="text"
          size={Math.max(3, (token.text?.length ?? 0) + 1)}
          className="border-0 bg-transparent font-mono text-xs font-bold text-[#2E2A26] outline-none placeholder:font-normal placeholder:text-[#A8A094]"
        />
      ) : (
        <>
          <span className={cn('font-bold', accentClass)}>{BLOCK_META[token.type].label}</span>
          {isVariable ? (
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={CHIP_LENGTH_MIN}
                max={CHIP_LENGTH_MAX}
                value={token.minLength ?? 1}
                onChange={(e) => onChange({ minLength: clampChipLength(Number(e.target.value)) })}
                className={CHIP_NUMBER_INPUT_CLASS}
              />
              <span className="text-[#A8A094]">–</span>
              <input
                type="number"
                min={(token.minLength ?? 1) + 1}
                max={CHIP_LENGTH_MAX}
                value={token.maxLength ?? (token.minLength ?? 1) + 1}
                onChange={(e) => onChange({ maxLength: clampChipLength(Number(e.target.value)) })}
                className={CHIP_NUMBER_INPUT_CLASS}
              />
            </div>
          ) : (
            <input
              type="number"
              min={CHIP_LENGTH_MIN}
              max={CHIP_LENGTH_MAX}
              value={token.length ?? 1}
              onChange={(e) => onChange({ length: clampChipLength(Number(e.target.value)) })}
              className={CHIP_NUMBER_INPUT_CLASS}
            />
          )}
          <button
            type="button"
            onClick={onToggleVariable}
            title={isVariable ? 'Use a fixed length' : 'Allow a variable length'}
            className="rounded p-0.5 text-[#A8A094] transition-colors hover:bg-[#F3EFE8] hover:text-[#B85C38]"
          >
            <ArrowLeftRight className="h-3 w-3" />
          </button>
        </>
      )}

      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove block"
        className="ml-0.5 rounded p-0.5 text-[#A8A094] transition-colors hover:bg-[#F3EFE8] hover:text-[#BE4D3A]"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

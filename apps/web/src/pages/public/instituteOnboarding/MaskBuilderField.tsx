import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Asterisk, CaseSensitive, Hash, Plus, Type, X, ArrowLeftRight, CheckCircle2, AlertCircle, type LucideIcon } from 'lucide-react';
import { FloatingInput, FieldError } from '../../../components/modals/onboarding/fields';
import { cn } from '../../../lib/utils';
import {
  buildIdFormatPattern,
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

const BLOCK_META: Record<MaskTokenType, { icon: LucideIcon; label: string; chip: string; iconClass: string }> = {
  text: { icon: Type, label: 'Text', chip: 'border-[#E7E0D4] bg-white', iconClass: 'text-[#7A736A]' },
  digits: { icon: Hash, label: 'Digits', chip: 'border-[#F0D9CC] bg-[#FFF8F2]', iconClass: 'text-[#B85C38]' },
  letters: { icon: CaseSensitive, label: 'Letters', chip: 'border-[#D5E3E8] bg-[#F3F8F9]', iconClass: 'text-[#3E6570]' },
  any: { icon: Asterisk, label: 'Any', chip: 'border-[#E7E0D4] bg-[#F9F6EF]', iconClass: 'text-[#5B5449]' },
};
const BLOCK_TYPES: MaskTokenType[] = ['text', 'digits', 'letters', 'any'];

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
  const tokensRef = useRef(tokens);
  tokensRef.current = tokens;
  const dragIdRef = useRef<string | null>(null);
  const [, bumpDrag] = useState(0);

  const derivedPattern = mask ? buildIdFormatPattern(mask) : null;
  const exampleMatches = derivedPattern && example ? new RegExp(derivedPattern).test(example) : null;
  const atLengthLimit = mask.length >= MASK_LENGTH_LIMIT;

  const commitTokens = (next: Chip[], blur = true) => {
    setTokens(next);
    onMaskChange(tokensToMask(next));
    if (blur) onMaskBlur?.();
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
    commitTokens([...tokens, token]);
  };

  const removeToken = (id: string) => commitTokens(tokens.filter((t) => t.id !== id));

  const updateToken = (id: string, updates: Partial<MaskToken>) => {
    commitTokens(tokens.map((t) => {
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

  const moveToken = (fromId: string, toId: string, blur = false) => {
    if (fromId === toId) return;
    const current = tokensRef.current;
    const from = current.findIndex((t) => t.id === fromId);
    const to = current.findIndex((t) => t.id === toId);
    if (from < 0 || to < 0 || from === to) return;
    const next = [...current];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    commitTokens(next, blur);
  };

  const moveTokenBy = (id: string, delta: number) => {
    const current = tokensRef.current;
    const from = current.findIndex((t) => t.id === id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= current.length) return;
    moveToken(id, current[to].id, true);
  };

  const setDragging = (id: string | null) => {
    dragIdRef.current = id;
    bumpDrag((n) => n + 1);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-semibold text-[#2E2A26]">{title}</p>
        <IdFormatExamplesPopover variant={exampleVariant} onApply={applyExample} />
      </div>

      <div
        className="flex min-h-[56px] flex-wrap items-center gap-2 rounded-xl bg-[#F3EFE8] px-3 py-2.5"
        onDragOver={(e) => {
          if (dragIdRef.current) e.preventDefault();
        }}
      >
        {tokens.length === 0 && (
          <p className="text-[12px] text-[#A8A094]">Add the parts of the ID, in order.</p>
        )}
        {tokens.map((token) => (
          <TokenChip
            key={token.id}
            token={token}
            dragging={dragIdRef.current === token.id}
            onChange={(u) => updateToken(token.id, u)}
            onToggleVariable={() => toggleVariable(token)}
            onRemove={() => removeToken(token.id)}
            onDragStart={() => setDragging(token.id)}
            onDragOver={(e) => {
              if (!dragIdRef.current) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const after = e.clientX > rect.left + rect.width / 2;
              const current = tokensRef.current;
              const from = current.findIndex((t) => t.id === dragIdRef.current);
              const over = current.findIndex((t) => t.id === token.id);
              if (from < 0 || over < 0 || from === over) return;
              // Wait until the pointer crosses the chip's midpoint so the
              // live reorder doesn't jitter back and forth.
              if (from < over && !after) return;
              if (from > over && after) return;
              moveToken(dragIdRef.current, token.id);
            }}
            onDragEnd={() => {
              setDragging(null);
              onMaskBlur?.();
            }}
            onNudge={(delta) => moveTokenBy(token.id, delta)}
          />
        ))}
      </div>

      <FieldError message={maskError} />

      <div className="flex flex-wrap items-center gap-1">
        {BLOCK_TYPES.map((type) => {
          const { label } = BLOCK_META[type];
          return (
            <button
              key={type}
              type="button"
              onClick={() => addToken(type)}
              disabled={atLengthLimit}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium text-[#7A736A] transition-colors hover:bg-[#F3EFE8] hover:text-[#2E2A26] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus className="h-3 w-3" />
              {label}
            </button>
          );
        })}
      </div>
      {atLengthLimit && (
        <p className="text-[11px] font-semibold text-[#BE4D3A]">Format is at the {MASK_LENGTH_LIMIT}-character limit.</p>
      )}

      <div>
        <FloatingInput
          label="Example that matches this format"
          value={example}
          onChange={(e) => onExampleChange(e.target.value.toUpperCase())}
          onBlur={onExampleBlur}
          error={exampleError}
        />
        {mask && example && exampleMatches !== null && !exampleError && (
          exampleMatches ? (
            <p className="mt-1.5 flex items-center gap-1 pl-1 text-[11px] font-semibold text-emerald-700">
              <CheckCircle2 className="h-3 w-3" /> Matches
            </p>
          ) : (
            <p className="mt-1.5 flex items-center gap-1 pl-1 text-[11px] font-semibold text-[#BE4D3A]">
              <AlertCircle className="h-3 w-3" /> Doesn't match yet
            </p>
          )
        )}
      </div>
    </div>
  );
}

function TokenChip({ token, dragging, onChange, onToggleVariable, onRemove, onDragStart, onDragOver, onDragEnd, onNudge }: {
  token: Chip;
  dragging: boolean;
  onChange: (updates: Partial<MaskToken>) => void;
  onToggleVariable: () => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDragOver: (e: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  onNudge: (delta: number) => void;
}) {
  const { icon: Icon, label, chip, iconClass } = BLOCK_META[token.type];
  const isVariable = token.minLength !== undefined;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        onDragOver(e);
      }}
      className={cn(
        'flex select-none items-center gap-1 rounded-lg border px-1.5 py-1 text-xs shadow-[0_1px_2px_rgba(46,42,38,0.04)]',
        chip,
        dragging && 'opacity-50',
      )}
    >
      <span
        draggable
        role="button"
        tabIndex={0}
        aria-label="Drag to reorder"
        title="Drag to reorder"
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', token.id);
          onDragStart();
        }}
        onDragEnd={onDragEnd}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') { e.preventDefault(); onNudge(-1); }
          if (e.key === 'ArrowRight') { e.preventDefault(); onNudge(1); }
        }}
        className="flex cursor-grab items-center gap-1 rounded py-0.5 pl-0.5 pr-0.5 text-[#C9BFAF] transition-colors hover:text-[#7A736A] active:cursor-grabbing"
      >
        <svg viewBox="0 0 12 16" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
          <circle cx="4" cy="3" r="1.2" fill="currentColor" />
          <circle cx="8" cy="3" r="1.2" fill="currentColor" />
          <circle cx="4" cy="8" r="1.2" fill="currentColor" />
          <circle cx="8" cy="8" r="1.2" fill="currentColor" />
          <circle cx="4" cy="13" r="1.2" fill="currentColor" />
          <circle cx="8" cy="13" r="1.2" fill="currentColor" />
        </svg>
        {token.type !== 'text' && (
          <>
            <Icon className={cn('h-3.5 w-3.5 shrink-0', iconClass)} />
            <span className={cn('font-semibold', iconClass)}>{label}</span>
          </>
        )}
      </span>

      {token.type === 'text' ? (
        <input
          autoComplete="off"
          data-1p-ignore=""
          data-lpignore="true"
          value={token.text ?? ''}
          onChange={(e) => onChange({ text: e.target.value.replace(/[#@*\s]/g, '') })}
          placeholder="text"
          size={Math.max(3, (token.text?.length ?? 0) + 1)}
          className="border-0 bg-transparent font-mono text-xs font-semibold text-[#2E2A26] outline-none placeholder:font-normal placeholder:text-[#A8A094]"
        />
      ) : (
        <>
          {isVariable ? (
            <div className="flex items-center gap-0.5">
              <ChipLengthInput
                value={token.minLength ?? 1}
                onCommit={(n) => onChange({ minLength: n })}
              />
              <span className="text-[#A8A094]">–</span>
              <ChipLengthInput
                value={token.maxLength ?? (token.minLength ?? 1) + 1}
                min={(token.minLength ?? 1) + 1}
                onCommit={(n) => onChange({ maxLength: n })}
              />
            </div>
          ) : (
            <ChipLengthInput
              value={token.length ?? 1}
              onCommit={(n) => onChange({ length: n })}
            />
          )}
          <button
            type="button"
            onClick={onToggleVariable}
            title={isVariable ? 'Use a fixed length' : 'Allow a range'}
            className="rounded p-0.5 text-[#C9BFAF] transition-colors hover:bg-black/[0.04] hover:text-[#B85C38]"
          >
            <ArrowLeftRight className="h-3 w-3" />
          </button>
        </>
      )}

      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove block"
        className="rounded p-0.5 text-[#C9BFAF] transition-colors hover:bg-black/[0.04] hover:text-[#BE4D3A]"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

/** Length field that can be cleared while typing, then commits a clamped number on blur. */
function ChipLengthInput({ value, min = CHIP_LENGTH_MIN, onCommit }: {
  value: number;
  min?: number;
  onCommit: (n: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);

  const commitDraft = (raw: string) => {
    if (raw === '') {
      setDraft(String(value));
      return;
    }
    onCommit(clampChipLength(Math.max(min, Number(raw))));
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-label="Length"
      draggable={false}
      value={focused ? draft : String(value)}
      onPointerDown={(e) => e.stopPropagation()}
      onFocus={() => { setFocused(true); setDraft(String(value)); }}
      onChange={(e) => {
        const raw = e.target.value.replace(/\D/g, '').slice(0, 2);
        setDraft(raw);
        if (raw !== '') onCommit(clampChipLength(Math.max(min, Number(raw))));
      }}
      onBlur={() => {
        setFocused(false);
        commitDraft(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      className="w-8 rounded border border-[#E7E0D4] bg-white px-0.5 py-0.5 text-center font-mono text-[11px] tabular-nums text-[#2E2A26] outline-none focus:border-[#B85C38]"
    />
  );
}

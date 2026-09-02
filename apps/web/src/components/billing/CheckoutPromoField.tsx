import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, Tag, X } from 'lucide-react';
import { Skeleton } from '../ui/skeleton';

export const PROMO_INVALID_MESSAGE = 'This promo code is not valid.';

const FIELD_EASE = [0.4, 0, 0.2, 1] as const;
const PROMO_LABEL = 'Add promotion code';
const SHELL_HEIGHT = 'h-10';
const SHELL_RADIUS = 'rounded-lg';
const WIDTH_TRANSITION = 'transition-[width] duration-[360ms] ease-[cubic-bezier(0.4,0,0.2,1)]';
const SHELL_SURFACE_TRANSITION = 'transition-[background-color,border-color,box-shadow] duration-[360ms] ease-[cubic-bezier(0.4,0,0.2,1)]';

function formatDiscountLabel(subtotalPaise: number, discountAmountPaise: number): string | null {
  if (discountAmountPaise <= 0 || subtotalPaise <= 0) return null;
  const pct = Math.round((discountAmountPaise / subtotalPaise) * 100);
  if (pct > 0 && pct <= 100) return `${pct}% off`;
  return null;
}

export type CheckoutPromoMode = 'idle' | 'input' | 'applied';

interface CheckoutPromoFieldProps {
  mode: CheckoutPromoMode;
  inputValue: string;
  appliedCode: string;
  discountAmountPaise: number;
  subtotalPaise: number;
  busy: boolean;
  removing: boolean;
  error: string | null;
  formatAmount: (paise: number) => string;
  onOpen: () => void;
  onClose: () => void;
  onInputChange: (value: string) => void;
  onApply: () => void;
  onRemove: () => void;
  onClearError: () => void;
}

export function CheckoutPromoField({
  mode,
  inputValue,
  appliedCode,
  discountAmountPaise,
  subtotalPaise,
  busy,
  removing,
  error,
  formatAmount,
  onOpen,
  onClose,
  onInputChange,
  onApply,
  onRemove,
  onClearError,
}: CheckoutPromoFieldProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [compactWidth, setCompactWidth] = useState<number | null>(null);
  const showApply = mode === 'input' && inputValue.trim().length > 0;
  const discountLabel = formatDiscountLabel(subtotalPaise, discountAmountPaise);
  const isExpanded = mode === 'input';
  const showPromoLabel = !inputValue.trim();

  const measureCompactWidth = useCallback(() => {
    if (!isExpanded && shellRef.current) setCompactWidth(shellRef.current.scrollWidth);
  }, [isExpanded]);

  useLayoutEffect(() => {
    measureCompactWidth();
  }, [measureCompactWidth, showPromoLabel]);

  useEffect(() => {
    if (!isExpanded) return undefined;
    const t = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(t);
  }, [isExpanded]);

  const handleInputChange = useCallback((value: string) => {
    onInputChange(value.toUpperCase());
    if (error) onClearError();
  }, [error, onClearError, onInputChange]);

  const handleInputBlur = useCallback(() => {
    setFocused(false);
    // Defer so Apply clicks still register before we collapse.
    window.setTimeout(() => {
      if (!inputValue.trim() && !busy && !error) onClose();
    }, 120);
  }, [inputValue, busy, error, onClose]);

  if (mode === 'applied') {
    return (
      <div className="flex items-start justify-between gap-4 pt-1">
        <div className="min-w-0">
          <div className="inline-flex max-w-full items-center gap-2 rounded-md bg-[#E7E0D4]/45 px-2.5 py-1.5">
            <Tag className="h-3.5 w-3.5 shrink-0 text-[#7A736A]" strokeWidth={2} />
            <span className="truncate text-[13px] font-medium tracking-wide text-[#2E2A26]">{appliedCode}</span>
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#7A736A]" aria-hidden />
            ) : (
              <button
                type="button"
                onClick={onRemove}
                className="shrink-0 rounded p-0.5 text-[#7A736A] transition-colors hover:bg-[#E7E0D4]/60 hover:text-[#2E2A26]"
                aria-label="Remove promotion code"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {discountLabel && !removing && (
            <motion.p
              initial={{ opacity: 0, y: -2 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: FIELD_EASE }}
              className="mt-1 text-[11px] text-[#A8A094]"
            >
              {discountLabel}
            </motion.p>
          )}
        </div>
        <div className="shrink-0 pt-0.5">
          {removing ? (
            <Skeleton className="h-4 w-[4.5rem] rounded bg-[#E7E0D4]/60" aria-hidden />
          ) : (
            <motion.span
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.25, ease: FIELD_EASE }}
              className="text-[13px] font-medium text-[#2E2A26]"
            >
              −{formatAmount(discountAmountPaise)}
            </motion.span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="pt-1">
      <div
        className={`inline-block max-w-full align-top ${WIDTH_TRANSITION}`}
        style={{ width: isExpanded ? '100%' : compactWidth != null ? `${compactWidth}px` : 'max-content' }}
      >
        <div
          ref={shellRef}
          className={`flex ${SHELL_HEIGHT} ${SHELL_RADIUS} items-stretch overflow-hidden ${SHELL_SURFACE_TRANSITION} ${
            isExpanded
              ? `w-full shadow-[0_1px_2px_rgba(46,42,38,0.04)] ${
                  error
                    ? 'border border-[#BE4D3A] bg-white'
                    : focused
                      ? 'border border-[#B85C38]/45 bg-white ring-2 ring-[#B85C38]/15'
                      : 'border border-[#E7E0D4] bg-white'
                }`
              : 'w-max cursor-pointer border border-transparent bg-[#E7E0D4]/55 hover:bg-[#E7E0D4]/70'
          }`}
        >
          <div className={`relative flex ${SHELL_HEIGHT} min-w-0 items-center ${isExpanded ? 'flex-1' : ''}`}>
            {showPromoLabel && (
              <span
                aria-hidden
                className="pointer-events-none shrink-0 whitespace-nowrap px-3.5 text-[13px] font-semibold leading-none text-[#2E2A26]"
              >
                {PROMO_LABEL}
              </span>
            )}
            {isExpanded ? (
              <input
                ref={inputRef}
                autoComplete="off"
                autoCapitalize="characters"
                data-1p-ignore=""
                data-lpignore="true"
                value={inputValue}
                onChange={(e) => handleInputChange(e.target.value)}
                onFocus={() => setFocused(true)}
                onBlur={handleInputBlur}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && showApply && !busy) {
                    e.preventDefault();
                    onApply();
                  }
                  if (e.key === 'Escape' && !inputValue.trim() && !busy) {
                    e.preventDefault();
                    onClose();
                  }
                }}
                aria-label={PROMO_LABEL}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'checkout-promo-error' : undefined}
                className={`absolute inset-0 bg-transparent px-3.5 text-[13px] leading-none focus:outline-none ${
                  error ? 'cursor-text text-[#BE4D3A]' : 'cursor-text text-[#2E2A26]'
                }`}
              />
            ) : (
              <button
                type="button"
                onClick={onOpen}
                aria-label={PROMO_LABEL}
                className="absolute inset-0 cursor-pointer bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/30 focus-visible:ring-offset-1"
              />
            )}
          </div>
          {isExpanded && (
            <div className="flex shrink-0 items-center">
              <AnimatePresence initial={false}>
                {busy ? (
                  <motion.div
                    key="spinner"
                    initial={{ opacity: 0, width: 0 }}
                    animate={{ opacity: 1, width: 'auto' }}
                    exit={{ opacity: 0, width: 0 }}
                    transition={{ duration: 0.18, ease: FIELD_EASE }}
                    className="flex items-center overflow-hidden px-3.5"
                  >
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7A736A]" aria-label="Applying promotion code" />
                  </motion.div>
                ) : showApply ? (
                  <motion.button
                    key="apply"
                    type="button"
                    initial={{ opacity: 0, width: 0 }}
                    animate={{ opacity: 1, width: 'auto' }}
                    exit={{ opacity: 0, width: 0 }}
                    transition={{ duration: 0.2, ease: FIELD_EASE }}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={onApply}
                    className="overflow-hidden whitespace-nowrap px-4 text-[13px] font-semibold text-[#B85C38]"
                  >
                    Apply
                  </motion.button>
                ) : null}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {error && mode === 'input' && (
          <motion.p
            id="checkout-promo-error"
            role="alert"
            initial={{ opacity: 0, y: -4, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto' }}
            exit={{ opacity: 0, y: -4, height: 0 }}
            transition={{ duration: 0.2, ease: FIELD_EASE }}
            className="mt-1.5 overflow-hidden text-[11px] text-[#BE4D3A]"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

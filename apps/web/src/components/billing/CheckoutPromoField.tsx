import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, Tag, X } from 'lucide-react';
import { Skeleton } from '../ui/skeleton';

export const PROMO_INVALID_MESSAGE = 'This promo code is not valid.';

const FIELD_EASE = [0.4, 0, 0.2, 1] as const;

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
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const showApply = mode === 'input' && inputValue.trim().length > 0;
  const discountLabel = formatDiscountLabel(subtotalPaise, discountAmountPaise);
  const isExpanded = mode === 'input';

  useEffect(() => {
    if (mode === 'input') {
      const t = window.setTimeout(() => inputRef.current?.focus(), 120);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [mode]);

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
      <motion.div
        layout
        initial={false}
        transition={{ layout: { duration: 0.28, ease: FIELD_EASE } }}
        style={{ originX: 0 }}
        className={isExpanded ? 'block w-full max-w-full' : 'inline-block max-w-full'}
      >
        <motion.div
          layout
          initial={false}
          transition={{ layout: { duration: 0.28, ease: FIELD_EASE } }}
          className={
            isExpanded
              ? `flex items-stretch overflow-hidden rounded-lg border bg-white shadow-[0_1px_2px_rgba(46,42,38,0.04)] transition-[border-color,box-shadow] duration-200 ${
                  error
                    ? 'border-[#BE4D3A]'
                    : focused
                      ? 'border-[#B85C38]/45 ring-2 ring-[#B85C38]/15'
                      : 'border-[#E7E0D4]'
                }`
              : 'inline-flex overflow-hidden rounded-full bg-[#E7E0D4]/55 transition-colors hover:bg-[#E7E0D4]/70'
          }
        >
          {isExpanded ? (
            <>
              <input
                ref={inputRef}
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
                placeholder="Add promotion code"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'checkout-promo-error' : undefined}
                className={`min-w-0 flex-1 bg-transparent px-3 py-2.5 text-[13px] placeholder:text-[#A8A094] focus:outline-none ${
                  error ? 'text-[#BE4D3A]' : 'text-[#2E2A26]'
                }`}
              />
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
                      className="overflow-hidden whitespace-nowrap px-4 text-[13px] font-semibold text-[#B85C38] transition-colors hover:bg-[#B85C38]/5"
                    >
                      Apply
                    </motion.button>
                  ) : null}
                </AnimatePresence>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={onOpen}
              className="whitespace-nowrap px-3.5 py-2 text-[13px] font-semibold text-[#2E2A26]"
            >
              Add promotion code
            </button>
          )}
        </motion.div>
      </motion.div>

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

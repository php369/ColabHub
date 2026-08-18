import { useState } from 'react';
import { Asterisk, CaseSensitive, Hash, Type } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '../../../components/ui/popover';
import { cn } from '../../../lib/utils';
import {
  parseMaskToTokens,
  type MaskTokenType,
} from '../../../utils/idFormatMask';

export interface IdFormatExample {
  title: string;
  mask: string;
  example: string;
}

const BLOCK_VISUAL: Record<MaskTokenType, { icon: typeof Type; className: string }> = {
  text: { icon: Type, className: 'border-[#E7E0D4] bg-white text-[#7A736A]' },
  digits: { icon: Hash, className: 'border-[#F0D9CC] bg-[#FFF8F2] text-[#B85C38]' },
  letters: { icon: CaseSensitive, className: 'border-[#D5E3E8] bg-[#F3F8F9] text-[#3E6570]' },
  any: { icon: Asterisk, className: 'border-[#E7E0D4] bg-[#F9F6EF] text-[#5B5449]' },
};

const STUDENT_EXAMPLES: IdFormatExample[] = [
  { title: 'Prefix + roll number', mask: 'AP###########', example: 'AP12345678901' },
  { title: 'Prefix + 8–9 digits', mask: 'AP#{8,9}', example: 'AP12345678' },
  { title: 'Year + department', mask: '####@@', example: '2024CS' },
  { title: 'Year, code, sequence', mask: '20##-CS-###', example: '2024-CS-001' },
];

const FACULTY_EXAMPLES: IdFormatExample[] = [
  { title: 'Prefix + employee number', mask: 'FAC###', example: 'FAC123' },
  { title: 'Institute code + ID', mask: 'EMP######', example: 'EMP102481' },
  { title: 'Department + year', mask: '@@####', example: 'CS2024' },
  { title: 'Prefix + mixed tail', mask: 'STU****', example: 'STU1A2B' },
];

function formatTokenLabel(token: ReturnType<typeof parseMaskToTokens>[number]): string {
  if (token.type === 'text') return token.text ? `"${token.text}"` : 'Text';
  if (token.minLength !== undefined && token.maxLength !== undefined && token.maxLength > token.minLength) {
    return `${token.minLength}–${token.maxLength} ${token.type === 'digits' ? 'digits' : token.type === 'letters' ? 'letters' : 'chars'}`;
  }
  const len = token.length ?? token.minLength ?? 1;
  const noun = token.type === 'digits' ? 'digit' : token.type === 'letters' ? 'letter' : 'char';
  return `${len} ${noun}${len === 1 ? '' : 's'}`;
}

function ExampleBlockStrip({ mask }: { mask: string }) {
  const tokens = parseMaskToTokens(mask);
  return (
    <div className="flex flex-wrap gap-1">
      {tokens.map((token, index) => {
        const meta = BLOCK_VISUAL[token.type];
        const Icon = meta.icon;
        return (
          <span
            key={`${token.type}-${index}`}
            className={cn(
              'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold',
              meta.className,
            )}
          >
            <Icon className="h-3 w-3 shrink-0 opacity-80" />
            {formatTokenLabel(token)}
          </span>
        );
      })}
    </div>
  );
}

interface IdFormatExamplesPopoverProps {
  variant: 'student' | 'faculty';
  onApply?: (mask: string, example: string) => void;
}

export function IdFormatExamplesPopover({ variant, onApply }: IdFormatExamplesPopoverProps) {
  const [open, setOpen] = useState(false);
  const examples = variant === 'student' ? STUDENT_EXAMPLES : FACULTY_EXAMPLES;
  const label = variant === 'student' ? 'student registration number' : 'faculty employee ID';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`See ${label} format examples`}
          className="text-[12px] font-semibold text-[#B85C38] transition-colors hover:text-[#A04E2E] focus-visible:outline-none focus-visible:underline"
        >
          Examples
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={8}
        className="w-[min(calc(100vw-2rem),22rem)] overflow-hidden rounded-xl border-[#E7E0D4] bg-white p-0 text-[#2E2A26] shadow-[0_16px_40px_-24px_rgba(46,42,38,0.45)]"
      >
        <div className="border-b border-[#E7E0D4] px-3.5 py-2.5">
          <p className="text-[12px] font-semibold text-[#2E2A26]">Starting points</p>
        </div>
        <ul className="max-h-[min(60vh,24rem)] divide-y divide-[#EFE9DF] overflow-y-auto">
          {examples.map((item) => (
            <li key={item.mask} className="px-3.5 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-[12.5px] font-semibold text-[#2E2A26]">{item.title}</p>
                {onApply && (
                  <button
                    type="button"
                    onClick={() => {
                      onApply(item.mask, item.example);
                      setOpen(false);
                    }}
                    className="shrink-0 text-[11.5px] font-semibold text-[#B85C38] transition-colors hover:text-[#A04E2E]"
                  >
                    Use
                  </button>
                )}
              </div>
              <div className="mt-1.5">
                <ExampleBlockStrip mask={item.mask} />
              </div>
              <p className="mt-1.5 font-mono text-[11px] text-[#7A736A]">{item.example}</p>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

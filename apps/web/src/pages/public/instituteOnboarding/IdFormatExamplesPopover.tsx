import { Asterisk, CaseSensitive, HelpCircle, Hash, Type } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '../../../components/ui/popover';
import { cn } from '../../../lib/utils';
import {
  buildIdFormatPattern,
  describeMaskTokens,
  parseMaskToTokens,
  type MaskTokenType,
} from '../../../utils/idFormatMask';

export interface IdFormatExample {
  title: string;
  description: string;
  mask: string;
  example: string;
}

const BLOCK_VISUAL: Record<MaskTokenType, { icon: typeof Type; label: string; className: string }> = {
  text: { icon: Type, label: 'Text', className: 'border-[#E7E0D4] bg-white text-[#7A736A]' },
  digits: { icon: Hash, label: '#', className: 'border-[#F0D9CC] bg-[#FFF8F2] text-[#B85C38]' },
  letters: { icon: CaseSensitive, label: '@', className: 'border-[#E0E8F0] bg-[#F4F8FC] text-[#4A6678]' },
  any: { icon: Asterisk, label: '*', className: 'border-[#E8E0F0] bg-[#FAF7FF] text-[#6B5B8A]' },
};

const STUDENT_EXAMPLES: IdFormatExample[] = [
  {
    title: 'Campus prefix + roll number',
    description: 'A fixed institute code followed by a fixed-length numeric roll number.',
    mask: 'AP###########',
    example: 'AP12345678901',
  },
  {
    title: 'Prefix + variable-length digits',
    description: 'Same prefix, but the numeric part can be 8 or 9 digits long.',
    mask: 'AP#{8,9}',
    example: 'AP12345678',
  },
  {
    title: 'Admission year + department code',
    description: 'Four digits for the batch year, then two letters for the department.',
    mask: '####@@',
    example: '2024CS',
  },
  {
    title: 'Year, separator, and sequence',
    description: 'Literals like hyphens are fixed characters — users must type them exactly.',
    mask: '20##-CS-###',
    example: '2024-CS-001',
  },
];

const FACULTY_EXAMPLES: IdFormatExample[] = [
  {
    title: 'Department prefix + employee number',
    description: 'A short fixed prefix with a fixed-length numeric employee ID.',
    mask: 'FAC###',
    example: 'FAC123',
  },
  {
    title: 'Institute code + numeric ID',
    description: 'Common when faculty IDs mirror a central HR numbering scheme.',
    mask: 'EMP######',
    example: 'EMP102481',
  },
  {
    title: 'Letters then admission year',
    description: 'Two-letter department code followed by a four-digit year segment.',
    mask: '@@####',
    example: 'CS2024',
  },
  {
    title: 'Mixed alphanumeric tail',
    description: 'Fixed prefix with letters or digits allowed in each remaining slot.',
    mask: 'STU****',
    example: 'STU1A2B',
  },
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
    <div className="flex flex-wrap gap-1.5">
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
            <span>{formatTokenLabel(token)}</span>
          </span>
        );
      })}
    </div>
  );
}

function ExampleCard({
  item,
  onApply,
}: {
  item: IdFormatExample;
  onApply?: (mask: string, example: string) => void;
}) {
  const tokens = parseMaskToTokens(item.mask);
  const pattern = buildIdFormatPattern(item.mask);

  return (
    <article className="rounded-xl border border-[#E7E0D4] bg-[#F9F6EF] p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h4 className="text-[13px] font-bold text-[#2E2A26]">{item.title}</h4>
          <p className="text-[11.5px] leading-snug text-[#7A736A]">{item.description}</p>
        </div>
        {onApply && (
          <button
            type="button"
            onClick={() => onApply(item.mask, item.example)}
            className="shrink-0 rounded-lg border border-[#E7E0D4] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#B85C38] transition-colors hover:border-[#B85C38] hover:bg-[#FFF8F2]"
          >
            Use
          </button>
        )}
      </div>

      <div className="mt-2.5 space-y-2">
        <ExampleBlockStrip mask={item.mask} />
        <p className="text-[11px] text-[#7A736A]">
          <span className="font-semibold text-[#2E2A26]">Reads as: </span>
          {describeMaskTokens(tokens)}
        </p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          <div className="rounded-lg border border-[#E7E0D4] bg-white px-2.5 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#A8A094]">Mask</p>
            <p className="mt-0.5 truncate font-mono text-[11px] font-bold text-[#2E2A26]" title={item.mask}>{item.mask}</p>
          </div>
          <div className="rounded-lg border border-[#E7E0D4] bg-white px-2.5 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#A8A094]">Example</p>
            <p className="mt-0.5 truncate font-mono text-[11px] font-bold text-[#2E2A26]" title={item.example}>{item.example}</p>
          </div>
        </div>
        <div className="rounded-lg border border-[#E7E0D4] bg-white px-2.5 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#A8A094]">Validation pattern</p>
          <p className="mt-0.5 break-all font-mono text-[10.5px] leading-relaxed text-[#7A736A]">{pattern}</p>
        </div>
      </div>
    </article>
  );
}

interface IdFormatExamplesPopoverProps {
  variant: 'student' | 'faculty';
  onApply?: (mask: string, example: string) => void;
}

export function IdFormatExamplesPopover({ variant, onApply }: IdFormatExamplesPopoverProps) {
  const examples = variant === 'student' ? STUDENT_EXAMPLES : FACULTY_EXAMPLES;
  const label = variant === 'student' ? 'student registration number' : 'faculty employee ID';

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`See ${label} format examples`}
          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#E7E0D4] bg-[#F9F6EF] text-[#7A736A] transition-colors hover:border-[#B85C38] hover:text-[#B85C38] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/30"
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={8}
        className="w-[min(calc(100vw-2rem),26rem)] rounded-2xl border-[#E7E0D4] bg-white p-0 shadow-[0_16px_40px_-24px_rgba(28,54,65,0.45)]"
      >
        <div className="border-b border-[#E7E0D4] px-4 py-3">
          <p className="text-[13px] font-bold text-[#2E2A26]">Format examples</p>
          <p className="mt-0.5 text-[11.5px] leading-snug text-[#7A736A]">
            Each block maps to part of the mask — fixed text, digits (<span className="font-mono font-semibold">#</span>),
            letters (<span className="font-mono font-semibold">@</span>), or either (<span className="font-mono font-semibold">*</span>).
            Pick one as a starting point, then adjust to match your institution.
          </p>
        </div>
        <div className="max-h-[min(60vh,28rem)] space-y-2.5 overflow-y-auto p-3">
          {examples.map((item) => (
            <ExampleCard key={item.mask} item={item} onApply={onApply} />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

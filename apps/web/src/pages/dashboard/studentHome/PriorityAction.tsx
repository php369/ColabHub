import { useNavigate } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Reveal } from '../../../components/ui/Reveal';

interface PriorityActionProps {
    label: string;
    description: string;
    href: string;
}

/** The single most urgent next step — surfaced above everything else. */
export function PriorityAction({ label, description, href }: PriorityActionProps) {
    const navigate = useNavigate();

    return (
        <Reveal>
            <div
                className="relative overflow-hidden rounded-lg border border-primary/25 bg-surface"
                style={{
                    background: 'linear-gradient(135deg, color-mix(in oklch, var(--primary) 6%, var(--surface)) 0%, var(--surface) 55%)',
                }}
            >
                <div
                    aria-hidden
                    className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full opacity-40"
                    style={{ background: 'radial-gradient(circle, color-mix(in oklch, var(--primary) 18%, transparent) 0%, transparent 70%)' }}
                />
                <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                    <div className="flex min-w-0 items-start gap-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <Sparkles className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Up next</p>
                            <h2 className="mt-1 font-heading text-lg font-bold tracking-tight text-text sm:text-xl">
                                {label}
                            </h2>
                            <p className="mt-1 text-sm leading-relaxed text-textSecondary">{description}</p>
                        </div>
                    </div>
                    <Button onClick={() => navigate(href)} className="w-full shrink-0 gap-2 sm:w-auto">
                        Go now
                        <ArrowRight className="h-4 w-4" />
                    </Button>
                </div>
            </div>
        </Reveal>
    );
}

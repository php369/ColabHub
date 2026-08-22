import { Check, Upload, Info, Users, Crown } from 'lucide-react';
import { cn } from '../../../utils/cn';
import { GroupData } from '../shared';

interface CollaborationInfoProps {
  group: GroupData | null;
  isLeader: boolean;
}

export const ContextInfoRow = ({ group, isLeader }: CollaborationInfoProps) => {
  if (!group) {
    return (
      <div className="mb-6 mt-1 flex flex-wrap items-center justify-center gap-3 text-xs font-medium text-textSecondary animate-in fade-in slide-in-from-top-2">
        <div className="flex items-center gap-2 rounded-md border border-border/50 bg-surfaceAlt/50 px-2 py-1">
          <span className="h-1.5 w-1.5 rounded-full bg-primary" />
          <span className="font-semibold text-text">Individual</span>
        </div>
        <span className="select-none opacity-20">•</span>
        <span className="text-muted-foreground">Solo project</span>
      </div>
    );
  }

  const memberNames = (group.members || []).map(m => m.name || m.studentId || m.email || 'Member');

  return (
    <div className="mb-6 mt-1 flex animate-in fade-in slide-in-from-top-2 flex-col items-center gap-2">
      <div className="flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/10 px-3 py-1.5">
        <span className="h-1.5 w-1.5 rounded-full bg-primary" />
        <span className="font-mono text-sm font-semibold tracking-wide text-primary">{group.groupCode}</span>
        {group.groupName && (
          <>
            <span className="select-none opacity-30">•</span>
            <span className="text-sm font-semibold text-text">{group.groupName}</span>
          </>
        )}
      </div>
      <div className="flex max-w-lg flex-wrap items-center justify-center gap-1.5 text-xs text-textSecondary">
        <Users className="h-3.5 w-3.5 shrink-0" />
        {memberNames.map((name, idx) => (
          <span key={idx} className="rounded-md bg-surfaceAlt/70 px-2 py-0.5 font-medium text-textSecondary">
            {name}
          </span>
        ))}
        {isLeader && (
          <span className="ml-1 inline-flex items-center gap-1 text-[10px] font-semibold text-warning">
            <Crown className="h-3 w-3" /> You lead
          </span>
        )}
      </div>
    </div>
  );
};

interface ProgressIndicatorProps {
  currentStep: number;
}

export const SubmissionProgress = ({ currentStep }: ProgressIndicatorProps) => {
  const steps = [
    { label: 'Connect', icon: Info },
    { label: 'Upload', icon: Upload },
    { label: 'Submit', icon: Check },
  ];

  return (
    <div className="mb-6 flex w-full flex-col items-center justify-center py-2">
      <div className="flex items-center gap-1">
        {steps.map((step, idx) => {
          const done = idx < currentStep;
          const active = idx === currentStep;
          const Icon = step.icon;
          return (
            <div key={step.label} className="flex items-center">
              <div
                className={cn(
                  'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors',
                  done || active
                    ? 'border-primary/30 bg-primary/10 text-primary'
                    : 'border-border bg-surfaceAlt text-muted-foreground'
                )}
              >
                {done ? <Check className="h-3 w-3" /> : <Icon className="h-3 w-3" />}
                <span>{step.label}</span>
              </div>
              {idx < steps.length - 1 && (
                <div
                  className={cn(
                    'mx-2 h-0.5 w-6 rounded-full transition-colors',
                    idx < currentStep ? 'bg-primary/40' : 'bg-border'
                  )}
                />
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs font-medium text-muted-foreground">
        {currentStep === 0 && 'Link your repository to start'}
        {currentStep === 1 && 'Upload required documents'}
        {currentStep === 2 && 'Ready to submit'}
      </p>
    </div>
  );
};

export const RepoChip = ({ url }: { url: string }) => {
  try {
    const clean = url.replace('https://github.com/', '').replace('github.com/', '');
    const [owner, repo] = clean.split('/');
    if (!owner || !repo) return null;

    return (
      <div className="absolute right-3 top-2.5 flex animate-in fade-in slide-in-from-left-2 items-center gap-2 rounded-lg border border-primary/20 bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">
        <span className="opacity-75">{owner}</span>
        <span className="opacity-30">/</span>
        <span>{repo}</span>
      </div>
    );
  } catch {
    return null;
  }
};

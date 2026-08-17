import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageSquare, X, Check, Loader2, Sparkles } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';
import { toast } from 'sonner';
import { apiClient } from '../../utils/api';
import { useFormGuard } from '../../contexts/FormGuardContext';
import { useDraftForm } from '../../hooks/useDraftForm';
import { Input } from '../ui/Input';
import { Textarea } from '../ui/Textarea';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Button } from '../ui/Button';
import { cn } from '../../utils/cn';
import { TOUCH_TARGET_CLASS } from '../ui/responsive';

const FEEDBACK_FORM_ID = 'feedback-widget';
const EMPTY_FEEDBACK_FORM = { title: '', description: '', type: 'General Feedback' };

const FEEDBACK_TYPES = [
  'Bug Report',
  'Feature Request',
  'UI/UX Feedback',
  'Performance Issue',
  'General Feedback',
] as const;

export function FeedbackWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [feedbackId, setFeedbackId] = useState('');
  const { user } = useAuthStore();

  const { value: formData, setValue: setFormData, restored, clear: clearDraft } = useDraftForm(
    FEEDBACK_FORM_ID,
    EMPTY_FEEDBACK_FORM
  );
  const isDirty = formData.title.trim() !== '' || formData.description.trim() !== '';
  useFormGuard(FEEDBACK_FORM_ID, isDirty && isOpen);

  const close = useCallback(() => {
    setIsOpen(false);
    window.setTimeout(() => {
      setIsSuccess(false);
      setFeedbackId('');
    }, 280);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, close]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const context = {
        url: window.location.href,
        browser: navigator.userAgent,
        os: navigator.platform,
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        timestamp: new Date().toISOString(),
        userEmail: user?.email || 'Anonymous',
      };

      const result = await apiClient.post<{ feedbackId?: string }>('/feedback', {
        ...formData,
        context,
      });

      if (!result.success) throw new Error('Failed to submit feedback');

      setFeedbackId(result.data?.feedbackId || 'Unknown');
      setIsSuccess(true);
      clearDraft();
    } catch {
      toast.error('Failed to send feedback. Please try again later.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div className="fixed bottom-5 right-4 z-40 sm:bottom-6 sm:right-6">
        <AnimatePresence>
          {isOpen && (
            <>
              <motion.button
                type="button"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="fixed inset-0 bg-black/25 backdrop-blur-[2px] sm:bg-black/15"
                aria-label="Close feedback"
                onClick={close}
              />

              <motion.div
                role="dialog"
                aria-labelledby="feedback-dialog-title"
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.97 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className={cn(
                  'fixed z-50 flex max-h-[min(32rem,calc(100dvh-6rem))] flex-col overflow-hidden',
                  'rounded-lg border border-border bg-surface shadow-[0_24px_56px_-20px_oklch(0%_0_0/0.35)]',
                  'bottom-[4.75rem] left-4 right-4 w-auto sm:absolute sm:bottom-[calc(100%+0.75rem)] sm:left-auto sm:right-0 sm:w-[min(calc(100vw-3rem),22rem)]'
                )}
              >
                <div className="flex items-center justify-between gap-3 border-b border-border bg-surfaceAlt/50 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <MessageSquare className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 id="feedback-dialog-title" className="text-sm font-semibold text-text">
                        Send feedback
                      </h3>
                      <p className="text-[11px] text-textSecondary">Help us improve ColabHub</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={close}
                    className={cn(
                      'flex shrink-0 items-center justify-center rounded-full text-textSecondary',
                      'hover:bg-black/5 hover:text-text dark:hover:bg-white/10',
                      TOUCH_TARGET_CLASS
                    )}
                    aria-label="Close"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  {isSuccess ? (
                    <div className="flex flex-col items-center py-6 text-center">
                      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-success/10 text-success">
                        <Check className="h-6 w-6" strokeWidth={2.5} />
                      </div>
                      <p className="text-sm font-semibold text-text">Thanks for the feedback</p>
                      <p className="mt-1 max-w-[240px] text-xs leading-relaxed text-textSecondary">
                        We read every submission. We may reach out if we need more detail.
                      </p>
                      {feedbackId && (
                        <p className="mt-4 rounded-md border border-border bg-surfaceAlt px-3 py-1.5 font-mono text-[10px] text-muted-foreground">
                          Ref {feedbackId}
                        </p>
                      )}
                      <Button type="button" onClick={close} className="mt-5 w-full" size="sm">
                        Done
                      </Button>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmit} className="space-y-3.5">
                      {restored && isDirty && (
                        <p className="rounded-md border border-primary/20 bg-primary/[0.05] px-3 py-2 text-xs text-primary">
                          Draft restored from your last visit.
                        </p>
                      )}

                      <div className="space-y-1.5">
                        <Label htmlFor="feedback-type" className="text-xs font-medium">
                          Type
                        </Label>
                        <Select
                          value={formData.type}
                          onValueChange={val => setFormData({ ...formData, type: val })}
                        >
                          <SelectTrigger id="feedback-type" className="h-9 bg-surface text-sm">
                            <SelectValue placeholder="Select type" />
                          </SelectTrigger>
                          <SelectContent className="z-[200]">
                            {FEEDBACK_TYPES.map(type => (
                              <SelectItem key={type} value={type}>{type}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="feedback-title" className="text-xs font-medium">
                          Title
                        </Label>
                        <Input
                          id="feedback-title"
                          value={formData.title}
                          onChange={e => setFormData({ ...formData, title: e.target.value })}
                          placeholder="Brief summary"
                          className="h-9 bg-surface text-sm"
                          maxLength={200}
                          required
                        />
                        <p className="text-right text-[10px] tabular-nums text-muted-foreground">
                          {formData.title.length}/200
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="feedback-desc" className="text-xs font-medium">
                          Details
                        </Label>
                        <Textarea
                          id="feedback-desc"
                          value={formData.description}
                          onChange={e => setFormData({ ...formData, description: e.target.value })}
                          placeholder="What happened? What did you expect?"
                          rows={4}
                          className="resize-none bg-surface text-sm"
                          maxLength={5000}
                          required
                        />
                        <p className="text-right text-[10px] tabular-nums text-muted-foreground">
                          {formData.description.length}/5000
                        </p>
                      </div>

                      <Button type="submit" disabled={isSubmitting} className="w-full gap-2" size="sm">
                        {isSubmitting ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Sending…
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-4 w-4" />
                            Send feedback
                          </>
                        )}
                      </Button>
                    </form>
                  )}
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        <motion.button
          type="button"
          onClick={() => setIsOpen(v => !v)}
          aria-expanded={isOpen}
          aria-label="Send feedback"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          className={cn(
            'flex h-11 w-11 items-center justify-center rounded-full border shadow-lg transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2',
            isOpen
              ? 'border-primary/30 bg-surface text-primary shadow-primary/10'
              : 'border-primary/20 bg-primary text-primary-foreground hover:bg-primary/90'
          )}
        >
          <MessageSquare className="h-5 w-5" />
        </motion.button>
      </div>
    </>
  );
}

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { BugIcon, XIcon, MessageSquareIcon } from '../ui/Icons';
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

const FEEDBACK_FORM_ID = 'feedback-widget';
const EMPTY_FEEDBACK_FORM = { title: '', description: '', type: 'General Feedback' };

export function FeedbackWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [feedbackId, setFeedbackId] = useState('');
  const { user } = useAuthStore();

  // P9A.2 (item 7): drafts survive a background token refresh / session
  // event, and the guard arms a beforeunload prompt while dirty.
  const { value: formData, setValue: setFormData, restored, clear: clearDraft } = useDraftForm(
    FEEDBACK_FORM_ID,
    EMPTY_FEEDBACK_FORM
  );
  const isDirty = formData.title.trim() !== '' || formData.description.trim() !== '';
  useFormGuard(FEEDBACK_FORM_ID, isDirty && isOpen);

  const feedbackTypes = [
    'Bug Report',
    'Feature Request',
    'UI/UX Feedback',
    'Performance Issue',
    'General Feedback'
  ];

  // Close on ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      // Gather context
      const context = {
        url: window.location.href,
        browser: navigator.userAgent,
        os: navigator.platform,
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        timestamp: new Date().toISOString(),
        userEmail: user?.email || 'Anonymous',
      };

      const payload = {
        ...formData,
        context,
      };

      const result = await apiClient.post<any>('/feedback', payload);

      if (!result.success) {
        throw new Error('Failed to submit feedback');
      }

      setFeedbackId(result.data?.feedbackId || 'Unknown');
      setIsSuccess(true);
      clearDraft();

    } catch (error) {
      toast.error('Failed to send feedback. Please try again later.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetAndClose = () => {
    setIsOpen(false);
    setTimeout(() => {
      setIsSuccess(false);
      setFeedbackId('');
    }, 300);
  };

  return (
    <>
      {/* Floating Button */}
      <motion.button
        className="fixed bottom-6 right-6 z-50 p-3 bg-primary text-primary-foreground rounded-full shadow-lg hover:bg-primary/90 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary"
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        onClick={() => setIsOpen(true)}
        aria-label="Give Feedback"
      >
        <BugIcon className="w-6 h-6" />
      </motion.button>

      {/* Modal */}
      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-end sm:justify-center px-4 py-6 sm:p-0 pointer-events-none">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/20 backdrop-blur-sm pointer-events-auto"
              onClick={resetAndClose}
            />

            {/* Modal Content */}
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.95 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="relative w-full max-w-sm bg-surface rounded-lg shadow-2xl pointer-events-auto overflow-hidden sm:mr-6 sm:mb-6 sm:absolute sm:bottom-20 sm:right-0"
            >
              {/* Header */}
              <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-surfaceAlt">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-primary/10 text-primary rounded-lg">
                    <MessageSquareIcon className="w-4 h-4" />
                  </div>
                  <h3 className="font-semibold text-text">Send Feedback</h3>
                </div>
                <button
                  onClick={resetAndClose}
                  className="p-1.5 text-textSecondary hover:text-text hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors"
                >
                  <XIcon className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5">
                {isSuccess ? (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="flex flex-col items-center justify-center py-6 text-center"
                  >
                    <div className="w-12 h-12 bg-success/10 text-success rounded-full flex items-center justify-center mb-3">
                      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <h4 className="font-semibold text-text mb-1">Thanks — this helps us improve the platform.</h4>
                    <p className="text-sm text-textSecondary mb-4">We may contact you if needed.</p>
                    <div className="text-xs font-mono text-textSecondary bg-surfaceAlt px-3 py-1.5 rounded-lg border border-border">
                      ID: {feedbackId}
                    </div>
                    <button
                      onClick={resetAndClose}
                      className="mt-6 w-full py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors"
                    >
                      Close
                    </button>
                  </motion.div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    {restored && isDirty && (
                      <p className="text-xs text-primary bg-primary/5 border border-primary/20 rounded-lg px-3 py-1.5">
                        Draft restored from your last visit.
                      </p>
                    )}
                    <div>
                      <Label htmlFor="feedback-type" className="text-xs mb-1">
                        Type
                      </Label>
                      <Select
                        value={formData.type}
                        onValueChange={(val) => setFormData({ ...formData, type: val })}
                      >
                        <SelectTrigger className="w-full text-sm border-border focus:border-primary/60 focus:ring-primary/30 bg-surface">
                          <SelectValue placeholder="Select type" />
                        </SelectTrigger>
                        <SelectContent className="z-[200]">
                          {feedbackTypes.map(type => (
                            <SelectItem key={type} value={type}>{type}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label htmlFor="feedback-title" className="text-xs mb-1">
                        Title
                      </Label>
                      <Input
                        id="feedback-title"
                        type="text"
                        value={formData.title}
                        onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                        placeholder="Brief summary..."
                        className="w-full text-sm border-border focus:border-primary/60 focus:ring-primary/30 bg-surface"
                        maxLength={200}
                        required
                      />
                      <p className="text-xs text-textSecondary text-right">{formData.title.length}/200</p>
                    </div>

                    <div>
                      <Label htmlFor="feedback-desc" className="text-xs mb-1">
                        Description
                      </Label>
                      <Textarea
                        id="feedback-desc"
                        value={formData.description}
                        onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                        placeholder="Please provide details..."
                        rows={4}
                        className="w-full text-sm resize-none border-border focus:border-primary/60 focus:ring-primary/30 bg-surface"
                        maxLength={5000}
                        required
                      />
                      <p className="text-xs text-textSecondary text-right">{formData.description.length}/5000</p>
                    </div>

                    <div className="pt-2">
                      <Button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full flex items-center justify-center py-2.5 px-4 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-70 disabled:cursor-not-allowed"
                      >
                        {isSubmitting ? (
                          <>
                            <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-primary-foreground" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                            Sending...
                          </>
                        ) : (
                          'Send Feedback'
                        )}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

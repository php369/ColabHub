import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { BugIcon, XIcon, MessageSquareIcon } from '../ui/Icons';
import { useAuthStore } from '../../stores/authStore';
import { toast } from 'sonner';
import { Input } from '../ui/Input';
import { Textarea } from '../ui/Textarea';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Button } from '../ui/Button';
export function FeedbackWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [feedbackId, setFeedbackId] = useState('');
  const { user } = useAuthStore();

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    type: 'General Feedback',
  });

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

      // Ensure your backend URL is correct or rely on a relative path if proxied
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api/v1';
      
      const response = await fetch(`${API_URL}/feedback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error('Failed to submit feedback');
      }

      const result = await response.json();
      setFeedbackId(result.data?._id?.substring(0, 8) || 'Unknown');
      setIsSuccess(true);
      setFormData({ title: '', description: '', type: 'General Feedback' });
      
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
        className="fixed bottom-6 right-6 z-50 p-3 bg-slate-900 text-white rounded-full shadow-lg hover:bg-slate-800 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-slate-900"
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
              className="fixed inset-0 bg-slate-900/20 backdrop-blur-sm pointer-events-auto"
              onClick={resetAndClose}
            />

            {/* Modal Content */}
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.95 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="relative w-full max-w-sm bg-white rounded-2xl shadow-2xl pointer-events-auto overflow-hidden sm:mr-6 sm:mb-6 sm:absolute sm:bottom-20 sm:right-0"
            >
              {/* Header */}
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-indigo-100 text-indigo-600 rounded-lg">
                    <MessageSquareIcon className="w-4 h-4" />
                  </div>
                  <h3 className="font-semibold text-slate-900">Send Feedback</h3>
                </div>
                <button
                  onClick={resetAndClose}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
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
                    <div className="w-12 h-12 bg-green-100 text-green-600 rounded-full flex items-center justify-center mb-3">
                      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <h4 className="font-semibold text-slate-900 mb-1">Thanks — this helps us improve the platform.</h4>
                    <p className="text-sm text-slate-500 mb-4">We may contact you if needed.</p>
                    <div className="text-xs font-mono text-slate-400 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-100">
                      ID: {feedbackId}
                    </div>
                    <button
                      onClick={resetAndClose}
                      className="mt-6 w-full py-2 bg-slate-900 text-white rounded-xl text-sm font-medium hover:bg-slate-800 transition-colors"
                    >
                      Close
                    </button>
                  </motion.div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                      <Label htmlFor="feedback-type" className="text-xs mb-1">
                        Type
                      </Label>
                      <Select 
                        value={formData.type} 
                        onValueChange={(val) => setFormData({ ...formData, type: val })}
                      >
                        <SelectTrigger className="w-full text-sm border-slate-300 focus:border-slate-400 focus:ring-slate-400 bg-white">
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
                        className="w-full text-sm border-slate-300 focus:border-slate-400 focus:ring-slate-400 bg-white"
                        required
                      />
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
                        className="w-full text-sm resize-none border-slate-300 focus:border-slate-400 focus:ring-slate-400 bg-white"
                        required
                      />
                    </div>

                    <div className="pt-2">
                      <Button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full flex items-center justify-center py-2.5 px-4 bg-slate-900 text-white rounded-xl text-sm font-medium hover:bg-slate-800 transition-colors disabled:opacity-70 disabled:cursor-not-allowed"
                      >
                        {isSubmitting ? (
                          <>
                            <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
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

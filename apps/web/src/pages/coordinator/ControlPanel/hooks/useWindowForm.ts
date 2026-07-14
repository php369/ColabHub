import { useState, useCallback } from 'react';
import { toast } from 'sonner';
import { WindowForm, Window, DomComponent } from '../types';
import { validateWindowCreation } from '../utils/windowValidation';

const initialWindowForm: WindowForm = {
  windowType: '',
  trackId: '',
  componentKey: '',
  startDate: '',
  endDate: ''
};

export const useWindowForm = (windows: Window[]) => {
  const [windowForm, setWindowForm] = useState<WindowForm>(initialWindowForm);

  const resetForm = useCallback(() => {
    setWindowForm(initialWindowForm);
  }, []);

  // Validate the single-window form before submission. `components` is the selected track's
  // DOM component list (empty if no track is selected yet).
  const validateForm = useCallback((components: DomComponent[], editingWindow?: Window | null) => {
    if (!windowForm.trackId) {
      toast.error('Please select a track');
      return false;
    }

    if (!windowForm.windowType) {
      toast.error('Please select a window type');
      return false;
    }

    const needsComponent = windowForm.windowType === 'submission' || windowForm.windowType === 'assessment';

    if (needsComponent && !windowForm.componentKey) {
      toast.error('Please select a DOM component');
      return false;
    }

    if (windowForm.componentKey && !components.some(c => c.key === windowForm.componentKey)) {
      toast.error("Selected component is not part of this track's DOM");
      return false;
    }

    if (!windowForm.startDate || !windowForm.endDate) {
      toast.error('Please fill all required fields');
      return false;
    }

    if (new Date(windowForm.endDate) <= new Date(windowForm.startDate)) {
      toast.error('End date must be after start date');
      return false;
    }

    const errors = validateWindowCreation(
      windowForm.windowType,
      windowForm.componentKey || undefined,
      windowForm.trackId,
      windowForm.startDate,
      windowForm.endDate,
      windows,
      components,
      editingWindow
    );

    if (errors.length > 0) {
      toast.error(errors[0]);
      return false;
    }

    return true;
  }, [windowForm, windows]);

  return {
    windowForm,
    setWindowForm,
    resetForm,
    validateForm
  };
};

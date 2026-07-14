import { useState, useCallback } from 'react';
import { toast } from 'sonner';
import { api } from '../../../../utils/api';
import { Window, WindowForm, WindowType } from '../types';
import { convertLocalDateTimeToISO, formatToLocalDateTime } from '../utils/dateTimeUtils';

/** Payload shape for POST /control/windows — one window, keyed by track + optional DOM component. */
export interface WindowPayload {
  windowType: WindowType;
  trackId: string;
  componentKey?: string;
  startDate: string;
  endDate: string;
}

export const useWindowManagement = () => {
  const [windows, setWindows] = useState<Window[]>([]);
  const [windowsLoading, setWindowsLoading] = useState(false);
  const [loading, setLoading] = useState(false);

  const fetchWindows = useCallback(async () => {
    setWindowsLoading(true);
    try {
      const response = await api.get('/control/windows');
      if (response.success && response.data) {
        setWindows(Array.isArray(response.data) ? response.data : []);
      } else {
        setWindows([]);
      }
    } catch (error: any) {
      console.error('Error fetching windows:', error);
      if (error.message?.includes('Too many requests')) {
        toast.error('Rate limit reached. Please wait a moment before refreshing.');
      }
      setWindows([]);
    } finally {
      setWindowsLoading(false);
    }
  }, []);

  const createWindow = useCallback(async (
    windowForm: WindowForm,
    editingWindow: Window | null
  ) => {
    setLoading(true);
    try {
      const startDate = convertLocalDateTimeToISO(windowForm.startDate);
      const endDate = convertLocalDateTimeToISO(windowForm.endDate);

      if (editingWindow) {
        // Editing only ever changes dates — type/track/component are immutable after creation.
        const response = await api.put(`/control/windows/${editingWindow._id}`, { startDate, endDate });

        if (response.success) {
          await fetchWindows();
          toast.success('Window updated successfully');
          return true;
        } else {
          toast.error(response.error?.message || 'Failed to update window');
          return false;
        }
      }

      const payload: WindowPayload = {
        windowType: windowForm.windowType as WindowType,
        trackId: windowForm.trackId,
        componentKey: windowForm.componentKey || undefined,
        startDate,
        endDate
      };

      const response = await api.post('/control/windows', payload);

      if (response.success) {
        await fetchWindows();
        toast.success('Window created successfully');
        return true;
      } else {
        toast.error(response.error?.message || 'Failed to create window');
        return false;
      }
    } catch (error: any) {
      console.error('Create window error:', error);
      toast.error(error.message || 'Failed to create window');
      return false;
    } finally {
      setLoading(false);
    }
  }, [fetchWindows]);

  // Generic bulk-create helper — used by both the semester plan wizard and (in principle) any
  // other bulk-creation flow. Each payload is POSTed independently; partial failures are reported
  // but don't block the successful ones.
  const createWindowsBulk = useCallback(async (payloads: WindowPayload[]) => {
    setLoading(true);
    try {
      const results = await Promise.allSettled(
        payloads.map(payload => api.post('/control/windows', payload))
      );

      const successful = results.filter(result =>
        result.status === 'fulfilled' && result.value.success
      ).length;

      const failed = results.length - successful;

      if (successful > 0) {
        if (failed === 0) {
          toast.success(`Successfully created ${successful} window${successful > 1 ? 's' : ''}`);
        } else {
          toast.success(`Created ${successful} window${successful > 1 ? 's' : ''}, ${failed} failed`);
        }
        await fetchWindows();
        return true;
      } else {
        toast.error('Failed to create any windows. Check for existing/overlapping windows.');
        return false;
      }
    } catch (error: any) {
      console.error('Bulk window creation error:', error);
      toast.error(error.message || 'Failed to create windows');
      return false;
    } finally {
      setLoading(false);
    }
  }, [fetchWindows]);

  const deleteWindow = useCallback(async (windowId: string) => {
    try {
      const response = await api.delete(`/windows/${windowId}`);

      if (response.success) {
        toast.success('Window deleted successfully');
        await fetchWindows();
        return true;
      } else {
        toast.error(response.error?.message || 'Failed to delete window');
        return false;
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete window');
      return false;
    }
  }, [fetchWindows]);

  const deleteMultipleWindows = useCallback(async (windowIds: string[]) => {
    try {
      const response = await api.delete('/windows/bulk', { ids: windowIds });

      if (response.success) {
        toast.success(`Successfully deleted ${windowIds.length} windows`);
        await fetchWindows();
        return true;
      } else {
        toast.error(response.error?.message || 'Failed to delete windows');
        return false;
      }
    } catch (error: any) {
      console.error('Bulk delete windows error:', error);
      toast.error(error.message || 'Failed to delete windows');
      return false;
    }
  }, [fetchWindows]);

  const prepareEditWindow = useCallback((window: Window): WindowForm => {
    const startDate = new Date(window.startDate);
    const endDate = new Date(window.endDate);

    return {
      windowType: window.windowType,
      trackId: window.trackId,
      componentKey: window.componentKey ?? '',
      startDate: formatToLocalDateTime(startDate),
      endDate: formatToLocalDateTime(endDate)
    };
  }, []);

  return {
    windows,
    windowsLoading,
    loading,
    fetchWindows,
    createWindow,
    createWindowsBulk,
    deleteWindow,
    deleteMultipleWindows,
    prepareEditWindow
  };
};

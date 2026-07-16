import { useState, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '../../../../utils/api';
import { queryKeys, staleTimes } from '../../../../lib/queryKeys';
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

/**
 * Coordinator window CRUD. P9A.1: the windows list is a cached query
 * (`queryKeys.windows.control()`) — ControlPanel screens render instantly from
 * cache on revisit instead of refetching into an empty list on every mount
 * (the O4 pop-in). Mutations invalidate the key; the list refetches in the
 * background while stale data stays on screen.
 */
export const useWindowManagement = () => {
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);

  const windowsQuery = useQuery({
    queryKey: queryKeys.windows.control(),
    queryFn: async (): Promise<Window[]> => {
      const response = await api.get('/control/windows');
      if (response.success && response.data) {
        return Array.isArray(response.data) ? response.data : [];
      }
      return [];
    },
    staleTime: staleTimes.standard,
  });

  const refreshWindows = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.windows.all }),
    [queryClient]
  );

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
          await refreshWindows();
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
        await refreshWindows();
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
  }, [refreshWindows]);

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
        await refreshWindows();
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
  }, [refreshWindows]);

  const deleteWindow = useCallback(async (windowId: string) => {
    try {
      const response = await api.delete(`/windows/${windowId}`);

      if (response.success) {
        toast.success('Window deleted successfully');
        await refreshWindows();
        return true;
      } else {
        toast.error(response.error?.message || 'Failed to delete window');
        return false;
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete window');
      return false;
    }
  }, [refreshWindows]);

  const deleteMultipleWindows = useCallback(async (windowIds: string[]) => {
    try {
      const response = await api.delete('/windows/bulk', { ids: windowIds });

      if (response.success) {
        toast.success(`Successfully deleted ${windowIds.length} windows`);
        await refreshWindows();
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
  }, [refreshWindows]);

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
    windows: windowsQuery.data ?? [],
    /** True only on the first-ever load (no cached data). */
    windowsLoading: windowsQuery.isLoading,
    loading,
    refreshWindows,
    createWindow,
    createWindowsBulk,
    deleteWindow,
    deleteMultipleWindows,
    prepareEditWindow
  };
};

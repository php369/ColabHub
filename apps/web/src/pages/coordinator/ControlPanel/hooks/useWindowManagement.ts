import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { toastAfterClose } from '../../../../hooks/ui/toastAfterClose';
import { api } from '../../../../utils/api';
import { useApiMutation } from '../../../../hooks/api/useApiQuery';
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
 * Coordinator window CRUD. P9A.1/P9A.7: the windows list is a cached query
 * (`queryKeys.windows.control()`) — ControlPanel screens render instantly from
 * cache on revisit instead of refetching into an empty list on every mount
 * (the O4 pop-in). Every mutation below goes through `useApiMutation`/
 * `useMutation` and invalidates the key on settle; the list refetches in the
 * background while stale data stays on screen.
 */
/**
 * G8: `instituteId` is the admin ControlPanel picker's selection — every
 * other role's `GET /control/windows` is hard-pinned server-side to its own
 * institute regardless of what's passed, so this stays `undefined` for
 * coordinator callers.
 */
export const useWindowManagement = (instituteId?: string | null) => {
  const queryClient = useQueryClient();

  const windowsQuery = useQuery({
    queryKey: queryKeys.windows.control(instituteId),
    queryFn: async (): Promise<Window[]> => {
      const response = await api.get('/control/windows', instituteId ? { instituteId } : undefined);
      if (response.success && response.data) {
        return Array.isArray(response.data) ? response.data : [];
      }
      return [];
    },
    staleTime: staleTimes.standard,
  });

  const refreshWindows = () => queryClient.invalidateQueries({ queryKey: queryKeys.windows.all });

  const upsertWindowMutation = useApiMutation<
    unknown,
    { form: WindowForm; editingWindow: Window | null }
  >(
    ({ form, editingWindow }) => {
      const startDate = convertLocalDateTimeToISO(form.startDate);
      const endDate = convertLocalDateTimeToISO(form.endDate);

      if (editingWindow) {
        // Editing only ever changes dates — type/track/component are immutable after creation.
        return api.put(`/control/windows/${editingWindow._id}`, { startDate, endDate });
      }

      const payload: WindowPayload = {
        windowType: form.windowType as WindowType,
        trackId: form.trackId,
        componentKey: form.componentKey || undefined,
        startDate,
        endDate,
      };
      return api.post('/control/windows', payload);
    },
    {
      invalidates: [queryKeys.windows.all],
    }
  );

  const createWindow = async (windowForm: WindowForm, editingWindow: Window | null) => {
    try {
      await upsertWindowMutation.mutateAsync({ form: windowForm, editingWindow });
      return true;
    } catch {
      // useApiMutation already surfaced the error toast.
      return false;
    }
  };

  // Bulk creation (semester plan wizard) POSTs each window independently and
  // reports partial failures — it doesn't fit useApiMutation's single-envelope
  // contract, so it stays a plain TanStack mutation over Promise.allSettled.
  const bulkCreateMutation = useMutation({
    mutationFn: async (payloads: WindowPayload[]) => {
      const results = await Promise.allSettled(
        payloads.map(payload => api.post('/control/windows', payload))
      );
      const successful = results.filter(
        result => result.status === 'fulfilled' && result.value.success
      ).length;
      return { successful, failed: results.length - successful };
    },
    onSuccess: async ({ successful, failed }) => {
      if (successful > 0) {
        toastAfterClose(
          failed === 0
            ? `Created ${successful} window${successful > 1 ? 's' : ''}`
            : `Created ${successful} window${successful > 1 ? 's' : ''}, ${failed} failed`,
        );
        await refreshWindows();
      } else {
        toast.error('Failed to create any windows. Check for existing or overlapping windows.');
      }
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to create windows');
    },
  });

  const createWindowsBulk = async (payloads: WindowPayload[]) => {
    try {
      const { successful } = await bulkCreateMutation.mutateAsync(payloads);
      return successful > 0;
    } catch {
      return false;
    }
  };

  const deleteWindowMutation = useApiMutation<unknown, string>(
    (windowId) => api.delete(`/windows/${windowId}`),
    {
      invalidates: [queryKeys.windows.all],
      successMessage: 'Window deleted successfully',
    }
  );

  const deleteWindow = async (windowId: string) => {
    try {
      await deleteWindowMutation.mutateAsync(windowId);
      return true;
    } catch {
      return false;
    }
  };

  const deleteMultipleWindowsMutation = useApiMutation<unknown, string[]>(
    (windowIds) => api.delete('/windows/bulk', { ids: windowIds }),
    { invalidates: [queryKeys.windows.all] }
  );

  const deleteMultipleWindows = async (windowIds: string[]) => {
    try {
      await deleteMultipleWindowsMutation.mutateAsync(windowIds);
      toast.success(`Successfully deleted ${windowIds.length} windows`);
      return true;
    } catch {
      return false;
    }
  };

  const endWindowMutation = useApiMutation<unknown, string>(
    (windowId) => api.post(`/control/windows/${windowId}/end`, {}),
    {
      invalidates: [queryKeys.windows.all],
      successMessage: 'Window ended',
    }
  );

  /** Close an open window at this moment, freeing the track for another. */
  const endWindowNow = async (windowId: string) => {
    try {
      await endWindowMutation.mutateAsync(windowId);
      return true;
    } catch {
      return false;
    }
  };

  const reopenWindowMutation = useApiMutation<unknown, { windowId: string; endDate: string }>(
    ({ windowId, endDate }) => api.post(`/control/windows/${windowId}/reopen`, { endDate }),
    {
      invalidates: [queryKeys.windows.all],
      successMessage: 'Window reopened',
    }
  );

  /** Start a fresh run on a closed window; the finished run is archived server-side. */
  const reopenWindow = async (windowId: string, endDate: string) => {
    try {
      await reopenWindowMutation.mutateAsync({ windowId, endDate });
      return true;
    } catch {
      return false;
    }
  };

  const prepareEditWindow = (window: Window): WindowForm => {
    const startDate = new Date(window.startDate);
    const endDate = new Date(window.endDate);

    return {
      windowType: window.windowType,
      trackId: window.trackId,
      componentKey: window.componentKey ?? '',
      startDate: formatToLocalDateTime(startDate),
      endDate: formatToLocalDateTime(endDate),
    };
  };

  return {
    windows: windowsQuery.data ?? [],
    /** True only on the first-ever load (no cached data). */
    windowsLoading: windowsQuery.isLoading,
    /** True while any write mutation is in flight. */
    loading:
      upsertWindowMutation.isPending ||
      bulkCreateMutation.isPending ||
      deleteWindowMutation.isPending ||
      deleteMultipleWindowsMutation.isPending ||
      endWindowMutation.isPending ||
      reopenWindowMutation.isPending,
    refreshWindows,
    createWindow,
    createWindowsBulk,
    deleteWindow,
    deleteMultipleWindows,
    endWindowNow,
    reopenWindow,
    prepareEditWindow,
  };
};

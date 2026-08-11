import { useState, useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../contexts/AuthContext';
import { api } from '../../../utils/api';
import { queryKeys, staleTimes } from '../../../lib/queryKeys';
import { useDashboardData } from '../../../hooks/api/useDashboardData';
import { DomComponent, TermTrack } from '../../../types/track';
import {
  EnrollmentWithTrack,
  GroupData,
  SubmissionRecord,
  EvaluationRecord,
  EvaluationComponent,
  getId,
  sortedComponents,
} from '../shared';

/**
 * Loads everything the DOM-driven SubmissionPage and AssessmentPage need from a
 * student's active enrollment: the enrollment (with its populated TermTrack), the
 * group (if any), raw submissions (solo + per-component group), and published
 * StudentEvaluations. Centralized here so both pages share one fetch/parse path.
 *
 * P9A.1: both fetches are cache-backed queries. The dashboard aggregate shares
 * `queryKeys.dashboard.data()` with DashboardPage (one network call feeds both);
 * the submission/evaluation bundle is keyed per (track, group), so switching
 * pages or tracks within staleTime renders instantly from cache.
 *
 * Multi-track students (more than one active enrollment this term) get a
 * `selectedEnrollmentId`/`setSelectedEnrollmentId` pair so the page can offer a
 * track switcher; single-track students never see it.
 *
 * P9A.4: the aggregate now returns one summary per track (`data.tracks[]`,
 * see `studentDashboardService.ts`) instead of a single flattened `group` —
 * for a student enrolled in two tracks, the old flat shape always resolved
 * `group`/`isLeader` against whichever enrollment the backend happened to
 * find first, regardless of which track was selected. `group` below is now
 * looked up from the *active* enrollment's own summary.
 */

interface SubmissionBundle {
  soloSubmissions: SubmissionRecord[];
  groupSubmissions: Record<string, SubmissionRecord>;
  evaluations: EvaluationRecord[];
}

export function useStudentTrackData() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState<string | null>(null);

  const dashboardQuery = useDashboardData(!!user);
  const trackSummaries: any[] = dashboardQuery.data?.tracks ?? [];

  const enrollments: EnrollmentWithTrack[] = useMemo(
    () => trackSummaries.map((t: any): EnrollmentWithTrack => ({
      _id: t.enrollmentId,
      trackId: {
        _id: t.trackId,
        projectTypeId: t.trackCode ?? t.trackLabel ?? '',
        dom: t.dom,
        groupRules: t.groupRules,
      } as TermTrack,
      groupId: t.group?._id,
      projectId: t.project?._id,
      facultyId: t.faculty?._id,
      status: 'active',
      applicationPath: t.applicationPath,
    })),
    [trackSummaries]
  );

  const activeEnrollment = useMemo(
    () => enrollments.find(e => e._id === selectedEnrollmentId) || enrollments[0] || null,
    [enrollments, selectedEnrollmentId]
  );
  const activeTrackSummary = useMemo(
    () => trackSummaries.find((t: any) => t.enrollmentId === activeEnrollment?._id) ?? null,
    [trackSummaries, activeEnrollment]
  );
  const group: GroupData | null = activeTrackSummary?.group ?? null;
  const faculty: { _id: string; name: string; email?: string; cabinLocation?: string } | null =
    activeTrackSummary?.faculty ?? null;

  const track: TermTrack | null = activeEnrollment?.trackId || null;
  const trackId = track?._id;
  const components: DomComponent[] = useMemo(() => sortedComponents(track), [track]);
  const isGroupMember = !!activeEnrollment?.groupId;
  const isLeader = isGroupMember ? !!group && getId(group.leaderId) === getId(user?.id) : true;

  const groupId = isGroupMember ? group?._id : undefined;

  const bundleQuery = useQuery<SubmissionBundle>({
    queryKey: queryKeys.submissions.studentBundle(trackId ?? '', groupId),
    enabled: !!track,
    staleTime: staleTimes.standard,
    queryFn: async () => {
      // Both fetches must be allowed to reject here — a real network/server
      // failure needs to surface as bundleQuery.isError, not silently render
      // as "no submissions yet"/"nothing graded yet" (see `isError` below).
      const [soloRes, evalRes] = await Promise.all([
        api.get('/submissions/my') as Promise<any>,
        api.get('/student-evaluations/my') as Promise<any>,
      ]);

      // /submissions/my responds with { submissions, message } — no success/data
      // envelope — and also returns some group-owned rows from a legacy path, so
      // filter those out; group submissions are fetched below per-component instead.
      const soloList: SubmissionRecord[] = Array.isArray(soloRes?.submissions) ? soloRes.submissions : [];
      const soloSubmissions = soloList.filter(s => !s.groupId);

      // /student-evaluations/my responds with { success, evaluations } — no data envelope.
      const evaluations: EvaluationRecord[] =
        evalRes?.success && Array.isArray(evalRes.evaluations) ? evalRes.evaluations : [];

      const groupSubmissions: Record<string, SubmissionRecord> = {};
      if (groupId && components.length) {
        const results = await Promise.all(
          components.map(async c => {
            try {
              const r: any = await api.get(`/group-submissions/${groupId}`, { componentKey: c.key });
              return r?.success && r.data ? ([c.key, r.data as SubmissionRecord] as const) : null;
            } catch {
              return null; // 404 = no submission yet for this component, expected
            }
          })
        );
        results.forEach(entry => {
          if (entry) groupSubmissions[entry[0]] = entry[1];
        });
      }

      return { soloSubmissions, groupSubmissions, evaluations };
    },
  });

  const soloSubmissions = bundleQuery.data?.soloSubmissions ?? [];
  const groupSubmissions = bundleQuery.data?.groupSubmissions ?? {};
  const evaluations = bundleQuery.data?.evaluations ?? [];

  const reload = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.submissions.all }),
    [queryClient]
  );

  const submissionByComponent = useMemo(() => {
    const map: Record<string, { type: 'solo' | 'group'; record: SubmissionRecord }> = {};
    soloSubmissions.forEach(s => {
      if (s.componentKey) map[s.componentKey] = { type: 'solo', record: s };
    });
    Object.entries(groupSubmissions).forEach(([key, record]) => {
      map[key] = { type: 'group', record };
    });
    return map;
  }, [soloSubmissions, groupSubmissions]);

  const evaluationComponentByKey = useMemo(() => {
    const map: Record<string, EvaluationComponent> = {};
    evaluations.forEach(ev => (ev.components || []).forEach(c => { map[c.componentKey] = c; }));
    return map;
  }, [evaluations]);

  const refetch = useCallback(() => {
    dashboardQuery.refetch();
    bundleQuery.refetch();
  }, [dashboardQuery, bundleQuery]);

  return {
    user,
    initializing: dashboardQuery.isLoading,
    enrollments,
    selectedEnrollmentId,
    setSelectedEnrollmentId,
    activeEnrollment,
    track,
    trackId,
    components,
    group,
    faculty,
    isGroupMember,
    isLeader,
    soloSubmissions,
    groupSubmissions,
    evaluations,
    loadingSubmissions: bundleQuery.isLoading && !!track,
    // A failed dashboard-summary or submission/evaluation-bundle fetch is a
    // distinct state from "no data yet" (same principle as DashboardPage's O2
    // fix) — SubmissionPage/AssessmentPage must show a real error+retry, not
    // an empty-state that implies the student has nothing.
    isError: dashboardQuery.isError || bundleQuery.isError,
    refetch,
    submissionByComponent,
    evaluationComponentByKey,
    reload,
  };
}

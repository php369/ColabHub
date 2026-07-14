import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import { api } from '../../../utils/api';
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
 * StudentEvaluations. Centralized here so both pages share one fetch/parse path
 * instead of duplicating the /users/dashboard-data + /submissions/my +
 * /group-submissions/:groupId + /student-evaluations/my wiring.
 *
 * Multi-track students (more than one active enrollment this term) get a
 * `selectedEnrollmentId`/`setSelectedEnrollmentId` pair so the page can offer a
 * track switcher; single-track students never see it.
 */
export function useStudentTrackData() {
  const { user } = useAuth();
  const [initializing, setInitializing] = useState(true);
  const [enrollments, setEnrollments] = useState<EnrollmentWithTrack[]>([]);
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState<string | null>(null);
  const [group, setGroup] = useState<GroupData | null>(null);
  const [soloSubmissions, setSoloSubmissions] = useState<SubmissionRecord[]>([]);
  const [groupSubmissions, setGroupSubmissions] = useState<Record<string, SubmissionRecord>>({});
  const [evaluations, setEvaluations] = useState<EvaluationRecord[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setInitializing(true);
      try {
        const res: any = await api.get('/users/dashboard-data');
        if (!mounted) return;
        if (res.success && res.data) {
          const active: EnrollmentWithTrack[] = (res.data.enrollments || []).filter(
            (e: EnrollmentWithTrack) => e.status === 'active' && e.trackId
          );
          setEnrollments(active);
          setGroup(res.data.group || null);
          setSelectedEnrollmentId(prev => prev ?? active[0]?._id ?? null);
        }
      } catch (error) {
        console.error('Failed to load dashboard data:', error);
      } finally {
        if (mounted) setInitializing(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [user?.id]);

  const activeEnrollment = useMemo(
    () => enrollments.find(e => e._id === selectedEnrollmentId) || enrollments[0] || null,
    [enrollments, selectedEnrollmentId]
  );
  const track: TermTrack | null = activeEnrollment?.trackId || null;
  const trackId = track?._id;
  const components: DomComponent[] = useMemo(() => sortedComponents(track), [track]);
  const isGroupMember = !!activeEnrollment?.groupId;
  const isLeader = isGroupMember ? !!group && getId(group.leaderId) === getId(user?.id) : true;

  const loadSubmissionData = useCallback(async () => {
    if (!track) {
      setSoloSubmissions([]);
      setGroupSubmissions({});
      setEvaluations([]);
      return;
    }
    setLoadingSubmissions(true);
    try {
      const [soloRes, evalRes] = await Promise.all([
        api.get('/submissions/my').catch(() => null) as Promise<any>,
        api.get('/student-evaluations/my').catch(() => null) as Promise<any>,
      ]);

      // /submissions/my responds with { submissions, message } — no success/data
      // envelope — and also returns some group-owned rows from a legacy path, so
      // filter those out; group submissions are fetched below per-component instead.
      const soloList: SubmissionRecord[] = Array.isArray(soloRes?.submissions) ? soloRes.submissions : [];
      setSoloSubmissions(soloList.filter(s => !s.groupId));

      // /student-evaluations/my responds with { success, evaluations } — no data envelope.
      const evalList: EvaluationRecord[] =
        evalRes?.success && Array.isArray(evalRes.evaluations) ? evalRes.evaluations : [];
      setEvaluations(evalList);

      if (isGroupMember && group?._id && components.length) {
        const results = await Promise.all(
          components.map(async c => {
            try {
              const r: any = await api.get(`/group-submissions/${group._id}`, { componentKey: c.key });
              return r?.success && r.data ? ([c.key, r.data as SubmissionRecord] as const) : null;
            } catch {
              return null; // 404 = no submission yet for this component, expected
            }
          })
        );
        const map: Record<string, SubmissionRecord> = {};
        results.forEach(entry => {
          if (entry) map[entry[0]] = entry[1];
        });
        setGroupSubmissions(map);
      } else {
        setGroupSubmissions({});
      }
    } finally {
      setLoadingSubmissions(false);
    }
  }, [track, isGroupMember, group?._id, components]);

  useEffect(() => {
    loadSubmissionData();
  }, [loadSubmissionData]);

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

  return {
    user,
    initializing,
    enrollments,
    selectedEnrollmentId,
    setSelectedEnrollmentId,
    activeEnrollment,
    track,
    trackId,
    components,
    group,
    isGroupMember,
    isLeader,
    soloSubmissions,
    groupSubmissions,
    evaluations,
    loadingSubmissions,
    submissionByComponent,
    evaluationComponentByKey,
    reload: loadSubmissionData,
  };
}

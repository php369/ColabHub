
import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  FileText, Github, Calendar, Users, UserCheck, Filter, SlidersHorizontal,
  ChevronRight, ChevronDown, ChevronUp, Clock, Eye, EyeOff, Video, MessageSquare, ShieldCheck
} from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { Button, Input, Label } from '../../components/ui';
import { Badge } from '../../components/ui/Badge';
import { Tabs, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { toast } from 'sonner';
import { api } from '../../utils/api';
import { useTrackWindows } from '../../hooks/useTrackWindows';
import { DomComponent } from '../../types/track';
import { SoloGradingModal } from './components/SoloGradingModal';
import { GroupGradingModal } from './components/GroupGradingModal';
import { EmptyState } from '../../components/ui/EmptyState';
import { FacultyAssessmentSkeleton } from '../../components/assessment/AssessmentSkeleton';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';

/**
 * Faculty grading page (P5, DOM-driven rewrite). Replaces the old page that
 * hardcoded CLA-1/2/3/External + a fixed conversion table and assumed a
 * single "current" assessment type derived from windows. Now: a faculty
 * member may have students across several tracks, each with its own DOM
 * component list; the faculty picks a track (if more than one) and a
 * component (tab), and grades whichever roster units apply, via the single
 * unified PUT /student-evaluations/score endpoint.
 */

interface RosterMember {
  student: { _id: string; name: string; email: string; studentId?: string };
  group: { _id: string; groupCode: string; groupName?: string } | null;
  project: { _id: string; title: string; projectId?: string } | null;
  trackId: string;
  domComponents: DomComponent[];
  evaluation: {
    _id: string;
    components: Array<{
      componentKey: string;
      kind: 'internal' | 'external';
      conduct: number;
      convert: number;
      comments?: string;
      absent?: boolean;
      absentReason?: string;
    }>;
    totalInternal: number;
    totalExternal: number;
    total: number;
    isPublished: boolean;
  } | null;
}

interface FacultySubmissionItem {
  source: 'submission' | 'group-submission';
  _id: string;
  componentKey: string;
  githubLink?: string;
  githubUrl?: string;
  reportUrl?: string;
  reportFile?: { url?: string };
  pptUrl?: string;
  presentationFile?: { url?: string };
  presentationUrl?: string;
  submittedAt: string;
  submittedBy?: { _id: string; name?: string; email?: string } | string;
  groupId?: string | { _id: string };
  studentId?: string | { _id: string };
  isGraded?: boolean;
  isGradeReleased?: boolean;
  facultyGrade?: number;
  facultyComments?: string;
  finalGrade?: number;
  comments?: string;
}

interface GradingUnit {
  key: string;
  isGroup: boolean;
  group: { _id: string; groupCode: string; groupName?: string } | null;
  project: { _id: string; title: string; projectId?: string } | null;
  members: RosterMember[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Mirrors the backend's conversion formula (convert = conduct * convertedWeight / conductedMarks). */
const computeConvertedScore = (conductScore: number, component: DomComponent): number => {
  if (!component || component.conductedMarks <= 0) return 0;
  return Math.min(component.convertedWeight, round1(conductScore * component.convertedWeight / component.conductedMarks));
};

const idOf = (value: string | { _id: string } | undefined): string | undefined =>
  typeof value === 'string' ? value : value?._id;

export function FacultyAssessmentPage() {
  // P9A.5 deep link (?trackId=…, e.g. from the faculty home grading-progress
  // card): initialize from the param, then let the existing trackIds-loaded
  // effect below validate/fall back — it already no-ops while trackIds is
  // still empty and only overrides an id that isn't in the loaded list.
  const [searchParams] = useSearchParams();
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [submissions, setSubmissions] = useState<FacultySubmissionItem[]>([]);
  const [meetingLogs, setMeetingLogs] = useState<Record<string, any[]>>({});
  const [initializing, setInitializing] = useState(true);
  const [loading, setLoading] = useState(false);

  const [selectedTrackId, setSelectedTrackId] = useState<string | undefined>(searchParams.get('trackId') || undefined);
  const [selectedComponentKey, setSelectedComponentKey] = useState<string | undefined>(undefined);
  const [expandedUnitKey, setExpandedUnitKey] = useState<string | null>(null);
  const [selectedProjectLogs, setSelectedProjectLogs] = useState<any[] | null>(null);

  const [gradingSolo, setGradingSolo] = useState<{ unit: GradingUnit; submission: FacultySubmissionItem | null } | null>(null);
  const [gradingGroup, setGradingGroup] = useState<{ unit: GradingUnit; submission: FacultySubmissionItem | null } | null>(null);

  const [confirmSolo, setConfirmSolo] = useState<{
    isOpen: boolean; grade: string; comments: string; absent: boolean; absentReason: string;
    unit: GradingUnit; componentKey: string; isPublished: boolean;
  } | null>(null);
  const [confirmGroup, setConfirmGroup] = useState<{
    isOpen: boolean; grades: Record<string, { grade: string; absent: boolean; absentReason: string }>;
    comments: string; unit: GradingUnit; componentKey: string;
  } | null>(null);

  const [filterStatus, setFilterStatus] = useState<'All' | 'Pending' | 'Graded'>('All');
  const [filterType, setFilterType] = useState<'All' | 'Solo' | 'Group'>('All');

  // Item 16: best-effort, read-only reference to whether internal marks are
  // currently visible to students for the track being graded. Not fetched
  // via the faculty roster endpoint (it only returns dom.components), so we
  // look it up from the terms endpoint (any authenticated user may read
  // active terms + their tracks). Failure here must never block grading.
  const [trackVisibility, setTrackVisibility] = useState<Record<string, boolean>>({});

  const { windows, isOpen } = useTrackWindows(selectedTrackId);

  useEffect(() => {
    const init = async () => {
      setInitializing(true);
      await Promise.all([fetchRoster(), fetchSubmissions(), fetchMeetingLogs()]);
      setInitializing(false);
    };
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchRoster = async () => {
    setLoading(true);
    try {
      const response = await api.get<RosterMember[]>('/student-evaluations/faculty');
      setRoster(response.success && Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      console.error('Error fetching faculty roster:', error);
      toast.error('Failed to fetch student roster');
      setRoster([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchSubmissions = async () => {
    try {
      const response = await api.get<{ submissions: FacultySubmissionItem[]; assignedGroupCount: number; assignedSoloCount: number }>(
        '/student-evaluations/submissions'
      );
      setSubmissions(response.success && response.data?.submissions ? response.data.submissions : []);
    } catch (error) {
      console.error('Error fetching submissions:', error);
      setSubmissions([]);
    }
  };

  const fetchMeetingLogs = async () => {
    try {
      const response = await api.get('/meetings/faculty');

      if (response.success && response.data && Array.isArray(response.data)) {
        const logsByProject: Record<string, any[]> = {};

        response.data.forEach((log: any) => {
          const projectId = typeof log.projectId === 'object' && log.projectId !== null
            ? log.projectId._id
            : log.projectId;

          const projectTitle = typeof log.projectId === 'object' && log.projectId !== null
            ? log.projectId.title
            : 'Unknown Project';

          if ((log.minutesOfMeeting || log.mom) && (log.status === 'approved' || log.status === 'mom-submitted')) {
            if (!logsByProject[projectId]) {
              logsByProject[projectId] = [];
            }

            const enrichedLog = {
              ...log,
              projectId: typeof log.projectId === 'object' && log.projectId !== null
                ? log.projectId
                : { _id: projectId, title: projectTitle }
            };

            logsByProject[projectId].push(enrichedLog);
          }
        });

        setMeetingLogs(logsByProject);
      } else {
        setMeetingLogs({});
      }
    } catch (error) {
      console.error('Failed to fetch meeting logs:', error);
      setMeetingLogs({});
    }
  };

  const handleGradeChange = async (logId: string, grade: number) => {
    if (grade < 0 || grade > 5) {
      toast.error('Grade must be between 0 and 5');
      return;
    }

    try {
      const response = await api.put(`/meetings/logs/${logId}/grade`, { grade });

      if (response.success) {
        toast.success('Grade saved');
        setMeetingLogs(prev => {
          const updated = { ...prev };
          Object.keys(updated).forEach(projectId => {
            updated[projectId] = updated[projectId].map(log =>
              log._id === logId ? { ...log, grade } : log
            );
          });
          return updated;
        });
      } else {
        toast.error((response as any).error?.message || 'Failed to save grade');
      }
    } catch (error) {
      toast.error('Failed to save grade');
    }
  };

  // ── DOM-driven grouping: roster rows -> per-track solo/group units ────────
  const { unitsByTrack, domComponentsByTrack, trackIds } = useMemo(() => {
    const unitsByTrack: Record<string, GradingUnit[]> = {};
    const domComponentsByTrack: Record<string, DomComponent[]> = {};
    const unitIndex: Record<string, Record<string, GradingUnit>> = {};

    for (const entry of roster) {
      const tId = entry.trackId;
      if (!domComponentsByTrack[tId]) domComponentsByTrack[tId] = entry.domComponents || [];
      if (!unitsByTrack[tId]) { unitsByTrack[tId] = []; unitIndex[tId] = {}; }

      const uKey = entry.group ? `group:${entry.group._id}` : `solo:${entry.student._id}`;
      let unit = unitIndex[tId][uKey];
      if (!unit) {
        unit = {
          key: uKey,
          isGroup: !!entry.group,
          group: entry.group,
          project: entry.project,
          members: [],
        };
        unitIndex[tId][uKey] = unit;
        unitsByTrack[tId].push(unit);
      }
      unit.members.push(entry);
    }

    return { unitsByTrack, domComponentsByTrack, trackIds: Object.keys(unitsByTrack) };
  }, [roster]);

  useEffect(() => {
    if (trackIds.length === 0) {
      setSelectedTrackId(undefined);
      return;
    }
    if (!selectedTrackId || !trackIds.includes(selectedTrackId)) {
      setSelectedTrackId(trackIds[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackIds.join(',')]);

  const sortedComponents = useMemo(
    () => (domComponentsByTrack[selectedTrackId ?? ''] ?? []).slice().sort((a, b) => a.order - b.order),
    [domComponentsByTrack, selectedTrackId]
  );

  useEffect(() => {
    if (sortedComponents.length === 0) {
      setSelectedComponentKey(undefined);
      return;
    }
    if (!selectedComponentKey || !sortedComponents.some(c => c.key === selectedComponentKey)) {
      const preferred =
        sortedComponents.find(c => isOpen('assessment', c.key)) ||
        sortedComponents.find(c => isOpen('submission', c.key)) ||
        sortedComponents[0];
      setSelectedComponentKey(preferred.key);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedComponents, windows]);

  const selectedDomComponent = sortedComponents.find(c => c.key === selectedComponentKey);

  // Item 16: best-effort internal-marks visibility lookup for tracks in view.
  useEffect(() => {
    if (trackIds.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const termsResp = await api.get<any[]>('/terms', { status: 'active' });
        if (!termsResp.success || !Array.isArray(termsResp.data)) return;
        const map: Record<string, boolean> = {};
        for (const term of termsResp.data) {
          const detail = await api.get<any>(`/terms/${term._id}`);
          if (detail.success && Array.isArray(detail.data?.tracks)) {
            for (const t of detail.data.tracks) {
              if (trackIds.includes(t._id)) {
                map[t._id] = t.visibility?.internalMarksVisibleToStudents ?? true;
              }
            }
          }
        }
        if (!cancelled) setTrackVisibility(map);
      } catch {
        // informational only (item 16) — never blocks grading
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackIds.join(',')]);

  const trackLabel = (trackId: string): string => {
    const titles = Array.from(new Set((unitsByTrack[trackId] || []).map(u => u.project?.title).filter(Boolean)));
    return titles.length > 0 ? titles.slice(0, 2).join(', ') : 'Track';
  };

  const findSubmissionForUnit = (unit: GradingUnit, componentKey: string | undefined): FacultySubmissionItem | undefined => {
    if (!componentKey) return undefined;
    return submissions.find(s => {
      if (s.componentKey !== componentKey) return false;
      return unit.isGroup
        ? idOf(s.groupId) === unit.group?._id
        : idOf(s.studentId) === unit.members[0]?.student._id;
    });
  };

  const unitsWithStatus = useMemo(() => {
    const trackUnits = unitsByTrack[selectedTrackId ?? ''] ?? [];
    return trackUnits.map(unit => {
      const memberStates = unit.members.map(m => ({
        member: m,
        component: m.evaluation?.components.find(c => c.componentKey === selectedComponentKey),
      }));
      const gradedCount = memberStates.filter(s => !!s.component).length;
      const status: 'Pending' | 'Partial' | 'Graded' =
        gradedCount === 0 ? 'Pending' : gradedCount === memberStates.length ? 'Graded' : 'Partial';
      const isPublished = unit.members.some(m => m.evaluation?.isPublished);
      const submission = findSubmissionForUnit(unit, selectedComponentKey);
      return { unit, memberStates, status, isPublished, submission };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitsByTrack, selectedTrackId, selectedComponentKey, submissions]);

  const filteredUnits = unitsWithStatus.filter(u => {
    if (filterType === 'Solo' && u.unit.isGroup) return false;
    if (filterType === 'Group' && !u.unit.isGroup) return false;
    if (filterStatus === 'Graded' && u.status !== 'Graded') return false;
    if (filterStatus === 'Pending' && u.status === 'Graded') return false;
    return true;
  });

  const openGradingModal = (unit: GradingUnit, submission?: FacultySubmissionItem) => {
    if (unit.isGroup) {
      setGradingGroup({ unit, submission: submission ?? null });
    } else {
      setGradingSolo({ unit, submission: submission ?? null });
    }
  };

  const normalizeSubmission = (s: FacultySubmissionItem | null, unit: GradingUnit) => ({
    projectTitle: unit.project?.title,
    submittedAt: s?.submittedAt,
    githubLink: s?.githubLink || s?.githubUrl,
    reportUrl: s?.reportUrl || s?.reportFile?.url,
    presentationUrl: s?.presentationUrl || s?.presentationFile?.url || s?.pptUrl,
    comments: s?.comments,
  });

  const onSaveSolo = async (grade: string, comments: string, absent: boolean, absentReason: string) => {
    if (!gradingSolo || !selectedComponentKey) return;
    const isPublished = !!gradingSolo.unit.members[0]?.evaluation?.isPublished;
    setConfirmSolo({
      isOpen: true, grade, comments, absent, absentReason,
      unit: gradingSolo.unit, componentKey: selectedComponentKey, isPublished,
    });
  };

  const executeSaveSolo = async () => {
    if (!confirmSolo) return;
    const { grade, comments, absent, absentReason, unit, componentKey } = confirmSolo;
    try {
      const student = unit.members[0].student;
      const response = await api.put('/student-evaluations/score', {
        studentId: student._id,
        groupId: null,
        componentKey,
        conductScore: absent ? 0 : parseFloat(grade || '0'),
        comments: comments || '',
        absent,
        absentReason: absent ? absentReason : undefined,
      });

      if (response.success) {
        toast.success('Grade submitted successfully');
        setConfirmSolo(null);
        setGradingSolo(null);
        fetchRoster();
      } else {
        throw new Error((response as any).error?.message || 'Failed to submit grade');
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to submit grade');
    }
  };

  const onSaveGroup = async (grades: Record<string, { grade: string; absent: boolean; absentReason: string }>, comments: string) => {
    if (!gradingGroup || !selectedComponentKey) return;
    setConfirmGroup({ isOpen: true, grades, comments, unit: gradingGroup.unit, componentKey: selectedComponentKey });
  };

  const executeSaveGroup = async () => {
    if (!confirmGroup) return;
    const { grades, comments, unit, componentKey } = confirmGroup;
    try {
      const results = await Promise.all(unit.members.map(m => {
        const g = grades[m.student._id] || { grade: '0', absent: false, absentReason: '' };
        return api.put('/student-evaluations/score', {
          studentId: m.student._id,
          groupId: unit.group?._id ?? null,
          componentKey,
          conductScore: g.absent ? 0 : parseFloat(g.grade || '0'),
          comments: comments || '',
          absent: g.absent,
          absentReason: g.absent ? g.absentReason : undefined,
        });
      }));

      const failed = results.filter(r => !r.success);
      if (failed.length === 0) {
        toast.success(`Successfully graded all ${unit.members.length} students`);
        setConfirmGroup(null);
        setGradingGroup(null);
        fetchRoster();
      } else {
        toast.error(`Failed to grade ${failed.length} students. Please try again.`);
      }
    } catch (error) {
      toast.error('Failed to submit group grades');
    }
  };

  if (initializing) {
    return (
      <div className="min-h-screen p-6 max-w-7xl mx-auto py-12">
        <FacultyAssessmentSkeleton />
      </div>
    );
  }

  if (roster.length === 0) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6 text-center">
        <EmptyState
          variant="empty"
          theme="amber"
          icon={ShieldCheck}
          subtitle="NOT ELIGIBLE"
          title="Assessment Access Restricted"
          description="You do not have any student working under you to grade."
          subDescription="Only faculty with accepted applications can access assessment features."
        />
      </div>
    );
  }

  const componentWindowOpen = selectedDomComponent
    ? isOpen('assessment', selectedDomComponent.key) || isOpen('submission', selectedDomComponent.key)
    : false;

  return (
    <div className="p-6 pb-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-7xl mx-auto space-y-6"
      >
        {/* Header (item 23: component name shown inline, same size/weight as the title) */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1 flex-wrap">
            {selectedDomComponent?.kind === 'external' ? (
              <UserCheck className="w-8 h-8 text-amber-600" />
            ) : (
              <Users className="w-8 h-8 text-amber-600" />
            )}
            <h1 className="text-4xl font-extrabold bg-clip-text text-transparent bg-gradient-to-r from-amber-600 to-amber-500 py-1">
              {selectedDomComponent?.kind === 'external' ? 'External Evaluation' : 'Internal Grading'}
            </h1>
            {selectedDomComponent && (
              <span className="text-4xl font-extrabold text-slate-400 dark:text-slate-500 py-1">
                — {selectedDomComponent.name}
              </span>
            )}
          </div>
          <p className="text-slate-500 font-medium mt-1 flex items-center gap-2 flex-wrap">
            Review submissions and provide grades
            {selectedTrackId && trackVisibility[selectedTrackId] !== undefined && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-500 text-xs font-medium rounded-full">
                {trackVisibility[selectedTrackId] ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                Internal marks {trackVisibility[selectedTrackId] ? 'visible' : 'hidden'} to students
              </span>
            )}
          </p>
        </div>

        {/* Track selector — only shown when the faculty has students across more than one track */}
        {trackIds.length > 1 && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-slate-400 uppercase font-bold tracking-wider">Track</span>
            <div className="flex bg-slate-100 dark:bg-slate-700/50 p-1 rounded-lg flex-wrap gap-1">
              {trackIds.map(tId => (
                <button
                  key={tId}
                  onClick={() => { setSelectedTrackId(tId); setSelectedComponentKey(undefined); }}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${selectedTrackId === tId
                    ? 'bg-white dark:bg-slate-600 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                    }`}
                >
                  {trackLabel(tId)}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Component tabs (item 17: driven by component.name, not hardcoded CLA/External badges) */}
        {sortedComponents.length > 0 && (
          <Tabs value={selectedComponentKey} onValueChange={setSelectedComponentKey}>
            <TabsList className="flex-wrap h-auto">
              {sortedComponents.map(c => (
                <TabsTrigger key={c.key} value={c.key}>
                  {c.name}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}

        {/* Inline, informational window-status message (not blocking — item 16 note) */}
        {selectedDomComponent && !componentWindowOpen && (
          <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-900/30 text-sm text-amber-700 dark:text-amber-400">
            <Clock className="w-4 h-4 flex-shrink-0" />
            Submission and assessment windows for <strong>&nbsp;{selectedDomComponent.name}&nbsp;</strong> are currently closed. You can still review and grade existing submissions.
          </div>
        )}

        {/* Content */}
        <div className="space-y-6">
          {loading ? (
            <div className="py-12">
              <FacultyAssessmentSkeleton />
            </div>
          ) : !selectedDomComponent ? (
            <div className="py-12 flex flex-col items-center justify-center text-center opacity-60">
              <FileText className="w-12 h-12 text-slate-300 mb-3" />
              <p className="text-slate-500 font-medium">This track has no assessment components configured yet.</p>
            </div>
          ) : (
            <>
              <div className="space-y-6">
                {/* Filters */}
                <div className="flex flex-wrap items-center gap-4 p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
                  <div className="flex items-center gap-2 text-sm text-slate-500 font-medium">
                    <Filter className="w-4 h-4" />
                    Filters:
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400 uppercase font-bold tracking-wider">Status</span>
                    <div className="flex bg-slate-100 dark:bg-slate-700/50 p-1 rounded-lg">
                      {(['All', 'Pending', 'Graded'] as const).map((status) => (
                        <button
                          key={status}
                          onClick={() => setFilterStatus(status)}
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${filterStatus === status
                            ? 'bg-white dark:bg-slate-600 text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                            }`}
                        >
                          {status}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="w-px h-6 bg-slate-200 dark:bg-slate-700 mx-2" />

                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400 uppercase font-bold tracking-wider">Type</span>
                    <div className="flex bg-slate-100 dark:bg-slate-700/50 p-1 rounded-lg">
                      {(['All', 'Solo', 'Group'] as const).map((type) => (
                        <button
                          key={type}
                          onClick={() => setFilterType(type)}
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${filterType === type
                            ? 'bg-white dark:bg-slate-600 text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                            }`}
                        >
                          {type}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="ml-auto text-xs text-slate-500 font-medium">
                    Showing {filteredUnits.length} of {unitsWithStatus.length}
                  </div>
                </div>

                {filteredUnits.length === 0 ? (
                  <div className="py-12 flex flex-col items-center justify-center text-center opacity-60">
                    <Filter className="w-12 h-12 text-slate-300 mb-3" />
                    <p className="text-slate-500 font-medium">No students match your filters</p>
                    <button
                      onClick={() => { setFilterStatus('All'); setFilterType('All'); }}
                      className="text-amber-600 text-sm mt-2 hover:underline"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <div className="grid gap-4">
                    {filteredUnits.map(({ unit, status, isPublished, submission }) => {
                      const isGraded = status === 'Graded';
                      const isPartial = status === 'Partial';
                      const isExpanded = expandedUnitKey === unit.key;
                      const githubUrl = submission?.githubLink || submission?.githubUrl;
                      const reportUrl = submission?.reportUrl || submission?.reportFile?.url;

                      return (
                        <motion.div
                          key={unit.key}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                        >
                          {/* Item 24: the whole card toggles expand/collapse on click; every
                              nested interactive element (grade button, deliverable links)
                              stops propagation so it doesn't also trigger the toggle. */}
                          <GlassCard
                            className="group relative overflow-hidden transition-all hover:shadow-md border-l-4 border-l-transparent hover:border-l-amber-500"
                            onClick={() => setExpandedUnitKey(isExpanded ? null : unit.key)}
                          >
                            <div className="p-5">
                              <div className="flex flex-col md:flex-row md:items-center gap-4 justify-between">
                                <div className="flex-1 space-y-2">
                                  <div className="flex items-start justify-between md:justify-start gap-4">
                                    <div>
                                      <h3 className="text-lg font-bold text-slate-900 dark:text-white group-hover:text-amber-700 dark:group-hover:text-amber-400 transition-colors leading-tight flex items-center gap-2">
                                        {unit.project?.title || 'Untitled Project'}
                                        {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                                      </h3>
                                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                                        <Badge variant={unit.isGroup ? 'secondary' : 'outline'} className="text-[10px] h-5 px-2 bg-amber-50 text-amber-700 border-amber-100">
                                          {unit.isGroup ? 'GROUP' : 'SOLO'}
                                        </Badge>

                                        <div className="flex items-center gap-2">
                                          {unit.isGroup ? (
                                            <div className="flex -space-x-1.5 overflow-hidden p-0.5">
                                              {unit.members.slice(0, 3).map((m, i) => (
                                                <div key={i} className="w-6 h-6 rounded-full border-2 border-white dark:border-slate-900 bg-amber-100 flex items-center justify-center text-[10px] font-bold text-amber-700 shadow-sm" title={m.student.name}>
                                                  {m.student.name?.charAt(0)}
                                                </div>
                                              ))}
                                              {unit.members.length > 3 && (
                                                <div className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 border-2 border-white dark:border-slate-900 flex items-center justify-center text-[9px] font-bold text-slate-500 shadow-sm">
                                                  +{unit.members.length - 3}
                                                </div>
                                              )}
                                            </div>
                                          ) : (
                                            <div className="w-6 h-6 rounded-full bg-amber-100 dark:bg-amber-900/40 border-2 border-white dark:border-slate-900 flex items-center justify-center text-[10px] font-bold text-amber-700 dark:text-amber-400 shadow-sm">
                                              {unit.members[0]?.student.name?.charAt(0)}
                                            </div>
                                          )}
                                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                            {unit.isGroup ? `Group ${unit.group?.groupCode}` : unit.members[0]?.student.name}
                                          </span>
                                        </div>

                                        {isPublished && (
                                          <>
                                            <div className="h-3 w-px bg-slate-200 dark:bg-slate-700 mx-1" />
                                            <Badge variant="info" className="text-[10px] h-5 px-2">Published</Badge>
                                          </>
                                        )}
                                      </div>
                                    </div>

                                    <div className="md:hidden">
                                      {isGraded ? (
                                        <Badge className="bg-green-100 text-green-700 hover:bg-green-100 border-none">Graded</Badge>
                                      ) : isPartial ? (
                                        <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100 border-none">Partial</Badge>
                                      ) : (
                                        <Badge variant="outline" className="text-slate-500 border-dashed">Pending</Badge>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-4 pt-1 flex-wrap">
                                    {githubUrl && (
                                      <a
                                        href={githubUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white transition-colors bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-md"
                                        title="View GitHub Repository"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <Github className="w-3.5 h-3.5" />
                                        <span className="hidden sm:inline">Repo</span>
                                      </a>
                                    )}

                                    {reportUrl && (
                                      <a
                                        href={reportUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white transition-colors bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-md"
                                        title="View Report"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <FileText className="w-3.5 h-3.5" />
                                        <span className="hidden sm:inline">Report</span>
                                      </a>
                                    )}

                                    {submission?.submittedAt && (
                                      <div className="flex items-center gap-1.5 text-xs text-slate-400 ml-auto md:ml-0">
                                        <Calendar className="w-3.5 h-3.5" />
                                        {new Date(submission.submittedAt).toLocaleDateString()}
                                      </div>
                                    )}
                                    {!submission && (
                                      <span className="text-xs text-slate-400 italic">No submission received yet</span>
                                    )}
                                  </div>

                                  {isExpanded && submission?.comments && (
                                    <div
                                      className="mt-2 p-3 bg-amber-50 dark:bg-amber-900/10 rounded-lg border border-amber-100 dark:border-amber-900/20 text-sm text-slate-700 dark:text-slate-300 italic"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      "{submission.comments}"
                                    </div>
                                  )}
                                </div>

                                <div className="flex items-center gap-4 pl-4 md:border-l border-slate-100 dark:border-slate-800">
                                  {isGraded ? (
                                    <div className="flex flex-col items-end">
                                      <span className="text-xs font-bold text-green-600 flex items-center gap-1">
                                        <UserCheck className="w-3 h-3" /> Fully Graded
                                      </span>
                                      <span className="text-[10px] text-slate-400">All students evaluated</span>
                                    </div>
                                  ) : isPartial ? (
                                    <div className="flex flex-col items-end">
                                      <span className="text-xs font-bold text-amber-600 flex items-center gap-1">
                                        <SlidersHorizontal className="w-3 h-3" /> In Progress
                                      </span>
                                      <span className="text-[10px] text-slate-400">Some students graded</span>
                                    </div>
                                  ) : (
                                    <div className="flex flex-col items-end">
                                      <span className="text-xs font-bold text-slate-400 flex items-center gap-1">Not Graded</span>
                                      <span className="text-[10px] text-slate-400">Ready for evaluation</span>
                                    </div>
                                  )}

                                  <Button
                                    onClick={(e) => { e.stopPropagation(); openGradingModal(unit, submission); }}
                                    className={`min-w-[120px] ${isGraded
                                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                                      : 'bg-amber-600 hover:bg-amber-700 text-white'
                                      }`}
                                  >
                                    {isGraded ? 'Edit Grades' : isPartial ? 'Continue Grading' : 'Grade Submission'}
                                    <ChevronRight className="w-4 h-4 ml-2 opacity-50" />
                                  </Button>
                                </div>
                              </div>
                            </div>
                          </GlassCard>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Meeting logs (unrelated to DOM components, kept as-is) */}
              {Object.keys(meetingLogs).length > 0 && (
                <div className="mt-6">
                  <h2 className="text-2xl font-bold text-slate-900 mb-4">Meeting Logs by Project</h2>
                  <div className="grid gap-4">
                    {Object.entries(meetingLogs)
                      .filter(([_, logs]) => logs.length > 0)
                      .map(([projectIdKey, logs]) => {
                        const isExpanded = selectedProjectLogs === logs;
                        const firstLog = logs[0];
                        const projectTitle = firstLog?.projectId?.title || 'Unknown Project';
                        const totalGrade = logs.reduce((sum, log) => sum + (log.grade || 0), 0);
                        const maxGrade = logs.length * 5;

                        return (
                          <GlassCard key={projectIdKey} className="p-6">
                            <button
                              onClick={() => setSelectedProjectLogs(isExpanded ? null : logs)}
                              className="w-full flex items-center justify-between text-left"
                            >
                              <div className="flex-1">
                                <div className="flex items-center gap-3 mb-1">
                                  <h3 className="text-lg font-semibold text-text">{projectTitle}</h3>
                                  <span className="px-3 py-1 bg-amber-500/10 text-amber-700 dark:text-amber-400 text-sm font-bold rounded-xl border border-amber-500/20">
                                    {totalGrade}/{maxGrade} marks
                                  </span>
                                </div>
                                <p className="text-sm text-textSecondary">
                                  {logs.length} meeting log{logs.length !== 1 ? 's' : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-sm text-textSecondary">{isExpanded ? 'Hide' : 'Show'}</span>
                                <ChevronDown className={`w-5 h-5 text-textSecondary transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                              </div>
                            </button>

                            {isExpanded && (
                              <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
                                {logs.map((log, index) => (
                                  <div key={log._id} className="p-4 bg-white/5 rounded-lg">
                                    <div className="flex items-start justify-between mb-3">
                                      <div className="flex items-center gap-3">
                                        <span className="text-base font-semibold text-slate-900">Meeting #{index + 1}</span>
                                        {log.status === 'approved' && <Badge variant="success">Approved</Badge>}
                                        {log.status === 'completed' && <Badge variant="info">Completed</Badge>}
                                      </div>
                                      <div className="flex items-center gap-2 text-sm text-textSecondary">
                                        {log.mode === 'online' ? <Video className="w-4 h-4" /> : <Users className="w-4 h-4" />}
                                        <span className="capitalize">{log.mode}</span>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-2 text-sm text-textSecondary mb-3">
                                      <Calendar className="w-4 h-4" />
                                      {new Date(log.meetingDate).toLocaleString()}
                                    </div>

                                    {log.location && (
                                      <div className="text-sm text-textSecondary mb-3">Location: {log.location}</div>
                                    )}

                                    <div className="mt-3 p-3 bg-white/5 rounded-lg">
                                      <h4 className="text-sm font-medium text-text mb-2 flex items-center gap-2">
                                        <MessageSquare className="w-4 h-4" />
                                        Minutes of Meeting
                                      </h4>
                                      <p className="text-sm text-textSecondary whitespace-pre-wrap">
                                        {log.minutesOfMeeting || log.mom}
                                      </p>
                                    </div>

                                    {log.attendees && log.attendees.length > 0 && (
                                      <div className="mt-3">
                                        <h4 className="text-sm font-medium text-text mb-2">Attendees</h4>
                                        <div className="flex flex-wrap gap-2">
                                          {log.attendees.map((attendee: any, idx: number) => (
                                            <span
                                              key={idx}
                                              className={`px-2 py-1 text-xs rounded-lg ${attendee.present
                                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                : 'bg-slate-50 text-slate-500 border border-slate-200'
                                                }`}
                                            >
                                              {attendee.studentId?.name || 'Student'}
                                              {attendee.present && ' ✓'}
                                            </span>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                    <div className="mt-4 pt-4 border-t border-white/10">
                                      <div className="flex items-center gap-4">
                                        <Label className="text-sm font-medium text-text">Grade (out of 5):</Label>
                                        <Input
                                          type="number"
                                          min="0"
                                          max="5"
                                          step="0.5"
                                          value={log.grade || ''}
                                          onChange={(e) => handleGradeChange(log._id, parseFloat(e.target.value))}
                                          className="w-20 px-3 py-1 bg-white/5 border border-white/10 rounded-lg text-text focus:outline-none focus:ring-2 focus:ring-primary"
                                          placeholder="0-5"
                                        />
                                        {log.grade !== undefined && log.grade !== null && (
                                          <span className="text-sm text-success">✓ Graded</span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </GlassCard>
                        );
                      })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Grading modals — keyed per (student/group, component) (P9A.7, item
            7a) so the draft/dirty-form hooks inside always initialize fresh
            for a genuinely new grading target, not just a prop-identity
            change from a background refetch. */}
        <SoloGradingModal
          key={`solo-${selectedComponentKey ?? ''}-${gradingSolo?.unit.members[0]?.student._id ?? 'none'}`}
          isOpen={!!gradingSolo}
          onClose={() => setGradingSolo(null)}
          student={gradingSolo?.unit.members[0] ?? null}
          submission={gradingSolo ? normalizeSubmission(gradingSolo.submission, gradingSolo.unit) : null}
          componentKey={selectedComponentKey ?? ''}
          componentName={selectedDomComponent?.name ?? ''}
          componentKind={selectedDomComponent?.kind ?? 'internal'}
          maxScore={selectedDomComponent?.conductedMarks ?? 0}
          domComponents={sortedComponents}
          onSave={onSaveSolo}
          getConvertedScore={(score: number) => selectedDomComponent ? computeConvertedScore(score, selectedDomComponent) : 0}
        />

        <GroupGradingModal
          key={`group-${selectedComponentKey ?? ''}-${gradingGroup?.unit.group?._id ?? 'none'}`}
          isOpen={!!gradingGroup}
          onClose={() => setGradingGroup(null)}
          group={gradingGroup?.unit.group ?? null}
          members={gradingGroup?.unit.members ?? []}
          submission={gradingGroup ? normalizeSubmission(gradingGroup.submission, gradingGroup.unit) : null}
          componentKey={selectedComponentKey ?? ''}
          componentName={selectedDomComponent?.name ?? ''}
          componentKind={selectedDomComponent?.kind ?? 'internal'}
          maxScore={selectedDomComponent?.conductedMarks ?? 0}
          domComponents={sortedComponents}
          onSave={onSaveGroup}
          getConvertedScore={(score: number) => selectedDomComponent ? computeConvertedScore(score, selectedDomComponent) : 0}
        />

        {confirmSolo && (
          <ConfirmDialog
            open={confirmSolo.isOpen}
            onOpenChange={(open) => !open && setConfirmSolo(null)}
            onConfirm={executeSaveSolo}
            title="Confirm Grade Submission"
            description={
              <>
                You are about to submit this grade. The grade will be visible to the coordinator.
                {confirmSolo.isPublished && (
                  <span className="mt-2 block rounded-lg border border-border bg-surface/50 p-3 text-sm">
                    Note: This evaluation is already published to the student.
                  </span>
                )}
              </>
            }
            confirmText="Submit Grade"
          />
        )}

        {confirmGroup && (
          <ConfirmDialog
            open={confirmGroup.isOpen}
            onOpenChange={(open) => !open && setConfirmGroup(null)}
            onConfirm={executeSaveGroup}
            title="Submit Group Grades"
            description={`You are about to submit grades for all ${confirmGroup.unit.members.length} students in this group.`}
            confirmText="Submit Group Grades"
          />
        )}
      </motion.div>
    </div>
  );
}

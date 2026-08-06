import { TermTrack } from '../models/TermTrack';
import { Window } from '../models/Window';
import { classifyWindow, WindowState } from '../utils/windowState';

/**
 * Final grades only make sense once the *entire* assessment cycle for a track
 * is done — every DOM component's submission window (students turn work in)
 * and assessment window (faculty/panel score it) has closed, internal and
 * external alike. This is the single source of truth for that gate, used by
 * both the read-only eligibility endpoint (drives the Grade Release page's UI)
 * and the release-final route itself (server-side enforcement — a disabled
 * button is not a security boundary).
 */

export interface ComponentEligibility {
  key: string;
  name: string;
  kind: 'internal' | 'external';
  submissionWindowStatus: WindowState | 'missing';
  assessmentWindowStatus: WindowState | 'missing';
}

export interface TrackGradeReleaseEligibility {
  trackId: string;
  eligible: boolean;
  components: ComponentEligibility[];
}

export async function getTrackGradeReleaseEligibility(trackId: string): Promise<TrackGradeReleaseEligibility> {
  const track = await TermTrack.findById(trackId).select('dom.components');
  if (!track) {
    return { trackId, eligible: false, components: [] };
  }

  const windows = await Window.find({
    trackId,
    windowType: { $in: ['submission', 'assessment'] },
  }).select('windowType componentKey startDate endDate').lean();

  const now = new Date();
  const findWindow = (type: 'submission' | 'assessment', componentKey: string) =>
    windows.find(w => w.windowType === type && w.componentKey === componentKey);

  const classify = (w?: { startDate: Date; endDate: Date }): WindowState | 'missing' =>
    w ? classifyWindow(now, w.startDate, w.endDate) : 'missing';

  const components: ComponentEligibility[] = track.dom.components.map((c) => ({
    key: c.key,
    name: c.name,
    kind: c.kind,
    submissionWindowStatus: classify(findWindow('submission', c.key)),
    assessmentWindowStatus: classify(findWindow('assessment', c.key)),
  }));

  const eligible = components.length > 0
    && components.every(c => c.submissionWindowStatus === 'closed' && c.assessmentWindowStatus === 'closed');

  return { trackId, eligible, components };
}

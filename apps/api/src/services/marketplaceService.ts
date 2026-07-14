import mongoose from 'mongoose';
import { Project } from '../models/Project';
import { Group } from '../models/Group';
import { User } from '../models/User';
import { TermTrack } from '../models/TermTrack';
import { ApplicationPhaseError, effectiveMaxSize } from './applicationPhaseService';

/**
 * Marketplace read model (P3 item 5): faculty-wise browsing with live vacancy
 * counts and server-side search/sort/filter for the student side. The faculty
 * triage side reuses applicationService.getFacultyApplications with filters.
 */

export interface MarketplaceFilters {
  /** Free-text search across project title/brief and faculty name */
  q?: string;
  department?: string;
  researchArea?: string;
  /** 'open' = unassigned projects; 'vacancy' = assigned but under member cap */
  availability?: 'open' | 'vacancy' | 'all';
  sort?: 'faculty' | 'recent' | 'vacancies';
}

export async function getMarketplace(
  trackId: string | mongoose.Types.ObjectId,
  filters: MarketplaceFilters = {}
) {
  const track = await TermTrack.findById(trackId);
  if (!track) throw new ApplicationPhaseError('TRACK_NOT_FOUND', 'Track not found');

  const projectQuery: any = {
    trackId: track._id,
    status: { $in: ['published', 'assigned'] },
  };
  if (filters.department) projectQuery.department = filters.department;
  if (filters.researchArea) projectQuery.researchAreas = filters.researchArea;
  if (filters.q) {
    const rx = new RegExp(filters.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    projectQuery.$or = [{ title: rx }, { brief: rx }, { facultyName: rx }];
  }

  const projects = await Project.find(projectQuery)
    .select('projectId title brief department researchAreas facultyId facultyName facultyIdNumber status assignedTo createdAt')
    .sort({ createdAt: -1 })
    .lean();

  // Live vacancy data: member caps for assigned projects, accepted-group
  // counts per faculty against the track's maxGroupsPerFaculty rule.
  const assignedGroupIds = projects
    .filter(p => p.status === 'assigned' && p.assignedTo)
    .map(p => p.assignedTo);
  const groups = await Group.find({ _id: { $in: assignedGroupIds } })
    .select('members maxSizeOverride')
    .lean();
  const groupById = new Map(groups.map(g => [g._id.toString(), g]));

  const facultyIds = [...new Set(projects.map(p => p.facultyId.toString()))];
  const acceptedCounts = await Project.aggregate([
    { $match: { trackId: track._id, status: 'assigned', facultyId: { $in: facultyIds.map(id => new mongoose.Types.ObjectId(id)) } } },
    { $group: { _id: '$facultyId', count: { $sum: 1 } } },
  ]);
  const acceptedByFaculty = new Map(acceptedCounts.map(c => [c._id.toString(), c.count]));

  const facultyUsers = await User.find({ _id: { $in: facultyIds } })
    .select('name email facultyId department designation cabinLocation')
    .lean();
  const facultyById = new Map(facultyUsers.map(f => [f._id.toString(), f]));

  const decorated = projects.map(p => {
    const group = p.assignedTo ? groupById.get(p.assignedTo.toString()) : undefined;
    const memberCap = group ? effectiveMaxSize(group as any, track) : undefined;
    const memberVacancies = group && memberCap !== undefined
      ? Math.max(memberCap - group.members.length, 0)
      : undefined;
    return {
      ...p,
      vacancy: p.status === 'published'
        ? { kind: 'open' as const }
        : { kind: 'assigned' as const, memberCap, memberCount: group?.members.length, memberVacancies },
    };
  });

  const filtered = decorated.filter(p => {
    if (filters.availability === 'open') return p.vacancy.kind === 'open';
    if (filters.availability === 'vacancy') {
      return p.vacancy.kind === 'assigned' && (p.vacancy.memberVacancies ?? 0) > 0;
    }
    return true;
  });

  // Faculty-wise grouping with per-faculty slot counts.
  const byFaculty = new Map<string, any>();
  for (const p of filtered) {
    const fid = p.facultyId.toString();
    if (!byFaculty.has(fid)) {
      const fac = facultyById.get(fid);
      const accepted = acceptedByFaculty.get(fid) ?? 0;
      byFaculty.set(fid, {
        faculty: {
          _id: fid,
          name: fac?.name ?? p.facultyName,
          email: fac?.email,
          facultyId: fac?.facultyId ?? p.facultyIdNumber,
          department: fac?.department,
          designation: fac?.designation,
          cabinLocation: fac?.cabinLocation,
        },
        groupSlots: {
          max: track.groupRules.maxGroupsPerFaculty,
          accepted,
          remaining: Math.max(track.groupRules.maxGroupsPerFaculty - accepted, 0),
        },
        projects: [],
      });
    }
    byFaculty.get(fid).projects.push(p);
  }

  let facultyList = [...byFaculty.values()];
  switch (filters.sort) {
    case 'vacancies':
      facultyList.sort((a, b) => b.groupSlots.remaining - a.groupSlots.remaining);
      break;
    case 'recent':
      facultyList.sort((a, b) =>
        Math.max(...b.projects.map((p: any) => +new Date(p.createdAt))) -
        Math.max(...a.projects.map((p: any) => +new Date(p.createdAt))));
      break;
    default:
      facultyList.sort((a, b) => a.faculty.name.localeCompare(b.faculty.name));
  }

  return {
    trackId: track._id,
    groupRules: track.groupRules,
    facultyCount: facultyList.length,
    projectCount: filtered.length,
    faculty: facultyList,
  };
}

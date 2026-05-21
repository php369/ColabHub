import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Users, User, Code, ArrowRight, CheckCircle, XCircle, Loader } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { generateGroupCode, formatGroupCode } from '../../utils/codeGenerator';
import { api } from '../../utils/api';
import { toast } from 'sonner';
import { useWindowStatus } from '../../hooks/useWindowStatus';
import { WindowClosedMessage } from '../../components/common/WindowClosedMessage';
import { GlassCard } from '../../components/ui/GlassCard';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Label } from '../../components/ui/label';
import { Checkbox } from '../../components/ui/checkbox';
import { cn } from '../../lib/utils';
import { DEPARTMENTS, SPECIALISATIONS } from '../../utils/constants';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../../components/ui/Card';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
import {
  Loader2,
  FileText,
  ChevronRight,
  LayoutGrid,
  UserPlus,
  UserCheck,
  ShieldCheck,
  GraduationCap,
  Briefcase,
  Maximize2,
  Minimize2,
  Eye,
  Trash2,
  ExternalLink,
  Info,
  RefreshCw,
  LogOut,
  ChevronDown,
  X,
  Check
} from 'lucide-react';
import { DashboardPageSkeleton } from '../../components/common/DashboardSkeletons';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '../../components/ui/dialog';
import { ConfirmationModal } from '../../components/ui/ConfirmationModal';
import { ApplicationEmptyState } from '../faculty/components/ApplicationEmptyState';

interface Project {
  _id: string;
  projectId: string;
  title: string;
  brief: string;
  facultyName: string;
  facultyIdNumber: string;
  prerequisites?: string;
  department: string;
}

const RESEARCH_AREAS_OPTIONS = [
  'Artificial Intelligence',
  'Machine Learning',
  'Data Science',
  'Generative AI / LLMs',
  'Web Development',
  'Mobile App Development',
  'Cloud Computing',
  'Cybersecurity',
  'Blockchain & Web3',
  'IoT',
  'Robotics',
  'Computer Vision',
  'NLP',
  'Software Engineering',
  'DevOps',
  'Database Systems',
  'Computer Networks',
  'UI/UX & HCI',
  'HealthTech',
  'Other'
];

interface MultiSelectProps {
  selected: string[];
  onChange: (selected: string[]) => void;
  options: string[];
  placeholder?: string;
  maxSelections?: number;
}

function MultiSelect({
  selected,
  onChange,
  options,
  placeholder = "Select options...",
  maxSelections = 5
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const filteredOptions = options.filter(option =>
    option.toLowerCase().includes(search.toLowerCase())
  );

  const handleSelect = (option: string) => {
    if (selected.includes(option)) {
      onChange(selected.filter(item => item !== option));
    } else {
      if (selected.length < maxSelections) {
        onChange([...selected, option]);
      }
    }
  };

  const handleRemove = (e: React.MouseEvent, option: string) => {
    e.stopPropagation();
    onChange(selected.filter(item => item !== option));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex min-h-11 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm hover:bg-slate-50/50 focus:outline-none focus:ring-1 focus:ring-slate-400 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-900/50 transition-all text-left"
        >
          <div className="flex flex-wrap gap-1.5 max-w-[90%] overflow-hidden py-0.5">
            {selected.length === 0 ? (
              <span className="text-slate-500">{placeholder}</span>
            ) : (
              selected.map(item => (
                <Badge
                  key={item}
                  variant="secondary"
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200 flex items-center gap-1 py-0.5 px-2 text-xs font-semibold rounded-md border-0"
                >
                  {item}
                  <span
                    onClick={(e) => handleRemove(e, item)}
                    className="hover:bg-slate-300 dark:hover:bg-slate-700 rounded-full p-0.5 transition-colors cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </span>
                </Badge>
              ))
            )}
          </div>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50 ml-2" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[300px] p-0 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-lg rounded-lg" align="start">
        <div className="p-2 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <input
            type="text"
            placeholder="Search areas..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex h-9 w-full rounded-md border border-slate-200 dark:border-slate-800 bg-transparent px-3 py-1 text-sm shadow-sm outline-none placeholder:text-slate-500 focus:border-slate-300 focus:ring-0 dark:bg-slate-950"
          />
        </div>
        <div className="max-h-[250px] overflow-y-auto p-1 space-y-0.5">
          {filteredOptions.length === 0 ? (
            <div className="py-6 text-center text-sm text-slate-500">No results found.</div>
          ) : (
            filteredOptions.map(option => {
              const isChecked = selected.includes(option);
              const isDisabled = !isChecked && selected.length >= maxSelections;
              return (
                <div
                  key={option}
                  onClick={() => !isDisabled && handleSelect(option)}
                  className={cn(
                    "relative flex w-full cursor-pointer select-none items-center rounded-md py-2 px-2.5 text-sm outline-none transition-colors hover:bg-slate-50 dark:hover:bg-slate-900/50",
                    isDisabled && "opacity-40 cursor-not-allowed",
                    isChecked && "bg-teal-50/50 text-teal-900 dark:bg-teal-950/20 dark:text-teal-100 font-medium"
                  )}
                >
                  <Checkbox
                    id={`popover-option-${option}`}
                    checked={isChecked}
                    disabled={isDisabled}
                    className="mr-2.5 pointer-events-none"
                  />
                  <span className="flex-1 select-none">{option}</span>
                  {isChecked && <Check className="h-4 w-4 text-teal-600 dark:text-teal-400 ml-auto" />}
                </div>
              );
            })
          )}
        </div>
        <div className="p-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/10 text-xs text-slate-500 flex justify-between items-center rounded-b-lg">
          <span>{selected.length} of {maxSelections} selected</span>
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-teal-600 hover:text-teal-700 dark:text-teal-400 dark:hover:text-teal-300 font-medium transition-colors"
            >
              Clear all
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function ApplicationPage() {
  const { user } = useAuth();
  const { isApplicationOpen, loading: windowLoading } = useWindowStatus();
  const [step, setStep] = useState<'choice' | 'group-formation' | 'member-details' | 'member-waiting' | 'application' | 'verify-members'>('choice');
  const [applicationType, setApplicationType] = useState<'solo' | 'group' | null>(null);
  const [groupAction, setGroupAction] = useState<'create' | 'join' | null>(null);
  const [groupCode, setGroupCode] = useState('');
  const [groupId, setGroupId] = useState('');
  const [groupData, setGroupData] = useState<any | null>(null);
  const [inputCode, setInputCode] = useState('');
  const [groupMembers, setGroupMembers] = useState<any[]>([]);
  const [memberDetails, setMemberDetails] = useState<any[]>([]);
  const [isGroupLeader, setIsGroupLeader] = useState(false);
  const [hasSubmittedDetails, setHasSubmittedDetails] = useState(false);
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(false);

  const [existingApplications, setExistingApplications] = useState<any[]>([]);
  const [eligibleProjectType, setEligibleProjectType] = useState<string | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [isProjectListExpanded, setIsProjectListExpanded] = useState(false);
  const [selectedApplication, setSelectedApplication] = useState<any | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Clear input code and reset actions when navigating back or switching steps
  useEffect(() => {
    if (step === 'choice') {
      setGroupAction(null);
      setInputCode('');
    } else if (!groupAction) {
      setInputCode('');
    }
  }, [groupAction, step]);

  // Confirmation Modal semi-dynamic state
  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: 'warning' | 'danger' | 'info' | 'success';
    action: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'warning',
    action: () => { },
  });

  const handleRevokeApplication = async (applicationId: string) => {
    setConfirmConfig({
      isOpen: true,
      title: 'Revoke Application',
      message: 'Are you sure you want to revoke this application? This will remove it from the faculty dashboard as well.',
      type: 'danger',
      action: async () => {
        try {
          setLoading(true);
          const response = await api.delete<any>(`/applications/${applicationId}`);
          if (response.success) {
            toast.success('Application revoked successfully');
            await fetchExistingApplication();
          }
        } catch (error: any) {
          toast.error(error.response?.data?.error?.message || 'Failed to revoke application');
        } finally {
          setLoading(false);
        }
      }
    });
  };

  // Check if application window is open
  const canApply = eligibleProjectType ? isApplicationOpen(eligibleProjectType) : false;

  // Form data
  const [formData, setFormData] = useState({
    department: '',
    specialization: '',
    cgpa: 0,
    semester: 1
  });
  const [deptOther, setDeptOther] = useState('');
  const [specOther, setSpecOther] = useState('');

  // Local state for group member additional details form (non-leaders)
  const [memberDept, setMemberDept] = useState('');
  const [memberDeptOther, setMemberDeptOther] = useState('');
  const [memberSpec, setMemberSpec] = useState('');
  const [memberSpecOther, setMemberSpecOther] = useState('');
  const [memberCgpa, setMemberCgpa] = useState('');

  // Research areas state for Solo / Leader application form
  const [researchAreas, setResearchAreas] = useState<string[]>([]);
  const [researchAreasOther, setResearchAreasOther] = useState('');

  // Research areas state for Group member details form
  const [memberResearchAreas, setMemberResearchAreas] = useState<string[]>([]);
  const [memberResearchAreasOther, setMemberResearchAreasOther] = useState('');

  useEffect(() => {
    if (user) {
      const uDept = user.profile?.department || user.department || '';
      const isUDeptOther = uDept && !DEPARTMENTS.includes(uDept as any);
      
      const uSpec = (user.profile as any)?.specialisation || (user.profile as any)?.specialization || user.specialisation || '';
      const isUSpecOther = uSpec && !SPECIALISATIONS.includes(uSpec as any);
      
      setFormData(prev => ({
        ...prev,
        department: isUDeptOther ? 'Others' : uDept,
        specialization: isUSpecOther ? 'Others' : uSpec
      }));
      if (isUDeptOther) setDeptOther(uDept);
      if (isUSpecOther) setSpecOther(uSpec);
      
      setMemberDept(isUDeptOther ? 'Others' : uDept);
      if (isUDeptOther) setMemberDeptOther(uDept);
      
      setMemberSpec(isUSpecOther ? 'Others' : uSpec);
      if (isUSpecOther) setMemberSpecOther(uSpec);
    }
  }, [user, user?.profile]);

  useEffect(() => {
    const initializeEligibility = async () => {
      await checkEligibility();
    };
    initializeEligibility();
  }, [user?.role]); // Re-run when user role becomes available

  useEffect(() => {
    if (eligibleProjectType) {
      const initializeData = async () => {
        setInitializing(true);
        try {
          await Promise.all([
            fetchProjects(),
            fetchExistingGroup(),
            fetchExistingApplication()
          ]);
        } catch (error) {
          console.error('Error initializing application data:', error);
        } finally {
          setInitializing(false);
        }
      };

      initializeData();
    }
  }, [eligibleProjectType]);

  // Determine initial step based on user's current state
  useEffect(() => {
    if (!initializing && groupId && groupMembers.length > 0) {
      if (isGroupLeader) {
        // Leader can go to application form
        if (step === 'choice') {
          setStep('application');
          setApplicationType('group');
        }
      } else {
        // Member logic - check if they have submitted details
        if (step === 'choice' || step === 'member-details') {
          if (hasSubmittedDetails) {
            setStep('member-waiting');
            setApplicationType('group');
          } else {
            setStep('member-details');
            setApplicationType('group');
          }
        }
      }
    }
  }, [initializing, groupId, groupMembers, isGroupLeader, hasSubmittedDetails, step]);

  const checkEligibility = async () => {
    try {
      // Wait for user data to be available
      if (!user?.role) {
        console.log('Waiting for user data...');
        return;
      }

      // Map role to project type
      const roleToProjectType: Record<string, string> = {
        'idp-student': 'IDP',
        'urop-student': 'UROP',
        'capstone-student': 'CAPSTONE'
      };

      const projectType = roleToProjectType[user.role];

      if (projectType) {
        setEligibleProjectType(projectType);
        console.log(`✅ User eligible for ${projectType} based on role: ${user.role}`);
      } else {
        toast.error('You are not eligible for any project type. Please contact admin.');
        console.error(`❌ Unknown role: ${user.role}`);
        setInitializing(false); // Stop loading if user is not eligible
      }
    } catch (error) {
      console.error('Error checking eligibility:', error);
      setInitializing(false);
    }
  };

  const fetchExistingGroup = async () => {
    try {
      const response = await api.get('/groups/my-group');
      if (response.success && response.data) {
        const group = response.data as any;
        setGroupData(group);
        setGroupCode(group.groupCode);
        setGroupId(group._id);
        const members = group.members || [];
        setGroupMembers(members);

        const isLeader = group.leaderId?._id === user?.id || group.leaderId === user?.id;
        setIsGroupLeader(isLeader);

        // If the leader has draft projects, initialize selectedProjects
        if (isLeader && group.draftProjects && group.draftProjects.length > 0) {
          const draftIds = group.draftProjects.map((p: any) => p._id || p);
          setSelectedProjects(draftIds);
        }

        if (group._id) {
          await fetchMemberDetails(group._id);
        }
      } else {
        // If response is successful but data is null/missing, handle as no group found
        if (groupId) {
          console.log('Group missing, resetting state...');
          setGroupData(null);
          setGroupId('');
          setGroupCode('');
          setGroupMembers([]);
          setStep('choice');
          setApplicationType(null);
        }
      }
    } catch (error: any) {
      console.log('Error or no existing group found:', error);
      // If we previously had a group but now it's gone (e.g. 404), reset
      if (groupId) {
        setGroupData(null);
        setGroupId('');
        setGroupCode('');
        setGroupMembers([]);
        setStep('choice');
        setApplicationType(null);
        toast.info('Group no longer exists. Returning to home.');
      }
    }
  };

  const fetchMemberDetails = async (groupId: string) => {
    try {
      console.log('Fetching member details for group:', groupId);
      const response = await api.get(`/groups/${groupId}/member-details`);
      console.log('Member details fetch response:', response);

      if (response.success && response.data) {
        const details = response.data as any[];
        setMemberDetails(details);

        // Check if current user has submitted details - try multiple ID comparison methods
        const currentUserId = user?.id;
        console.log('Current user ID:', currentUserId);
        console.log('Details user IDs:', details.map(d => ({
          userId: d.userId,
          userIdId: d.userId?._id,
          userIdString: d.userId?.toString?.(),
          department: d.department
        })));

        const userDetails = details.find(d => {
          const detailUserId = d.userId?._id || d.userId;
          const detailUserIdString = typeof detailUserId === 'string' ? detailUserId : (detailUserId as any)?.toString?.();
          const currentUserIdString = typeof currentUserId === 'string' ? currentUserId : (currentUserId as any)?.toString?.();

          return detailUserIdString === currentUserIdString;
        });

        setHasSubmittedDetails(!!userDetails);

        console.log('Member details fetched:', {
          detailsCount: details.length,
          hasSubmittedDetails: !!userDetails,
          userDetails: userDetails,
          currentUserId: currentUserId
        });
      } else {
        console.log('No member details in response or unsuccessful response');
        setMemberDetails([]);
        setHasSubmittedDetails(false);
      }
    } catch (error) {
      console.error('Error fetching member details:', error);
      setMemberDetails([]);
      setHasSubmittedDetails(false);
    }
  };

  const renderGroupMembersPanel = () => {
    return (
      <Card className="border-teal-200 dark:border-teal-800 shadow-lg bg-white dark:bg-slate-900 overflow-hidden">
        <CardHeader className="bg-slate-50/50 dark:bg-slate-900/10 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-teal-600" />
              <CardTitle className="text-lg font-bold">Group Details</CardTitle>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={async () => {
                setIsRefreshing(true);
                await Promise.all([
                  fetchExistingGroup(),
                  groupId ? fetchMemberDetails(groupId) : Promise.resolve()
                ]);
                setTimeout(() => setIsRefreshing(false), 800);
                toast.success('Group data refreshed');
              }}
              className="h-8 w-8 text-slate-500 hover:text-teal-600 hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Refresh Group"
              disabled={loading || isRefreshing}
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </Button>
          </div>
          <CardDescription>
            {groupMembers.length}/4 Members Joined
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-6 space-y-6">
          {/* Group Code */}
          <div className="p-4 bg-teal-50/50 dark:bg-teal-900/10 border border-teal-100 dark:border-teal-800/50 rounded-xl flex items-center justify-between">
            <div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-0.5">Group Code</p>
              <p className="text-xl font-mono font-bold text-teal-600 tracking-wider">
                {formatGroupCode(groupCode)}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                navigator.clipboard.writeText(groupCode);
                toast.success('Code copied to clipboard!');
              }}
              className="h-8 text-xs font-semibold text-teal-600 border-teal-200 hover:bg-teal-50"
            >
              Copy Code
            </Button>
          </div>

          {/* Members List */}
          <div className="space-y-3">
            <p className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Team Members</p>
            <div className="space-y-3">
              {groupMembers.map((member: any, index: number) => {
                const isLeader = groupData?.leaderId?._id === member._id || groupData?.leaderId === member._id || groupData?.leaderId?._id === member.id || groupData?.leaderId === member.id;
                const isCurrentUser = member._id === user?.id || member.id === user?.id;
                
                // Find matching details
                const detail = memberDetails.find(d => {
                  const detailUserId = d.userId?._id || d.userId;
                  const memberUserId = member._id || member.id;
                  const detailUserIdString = typeof detailUserId === 'string' ? detailUserId : (detailUserId as any)?.toString?.();
                  const memberUserIdString = typeof memberUserId === 'string' ? memberUserId : (memberUserId as any)?.toString?.();
                  return detailUserIdString === memberUserIdString;
                });
                
                const hasSubmitted = !!detail && detail.cgpa !== undefined && detail.cgpa !== null;

                return (
                  <div 
                    key={member._id || index} 
                    className={`p-3.5 rounded-xl border transition-all flex flex-col gap-2
                      ${isCurrentUser 
                        ? 'border-teal-500/30 bg-teal-50/50 dark:bg-teal-900/10' 
                        : 'border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30'}
                    `}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shadow-sm
                          ${isLeader ? 'bg-purple-600' : 'bg-teal-600'}
                        `}>
                          {(member.name || 'U').charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                            {member.name || 'Unknown'}
                            {isCurrentUser && (
                              <Badge variant="secondary" className="text-[9px] px-1 h-4 bg-teal-100 text-teal-700 dark:bg-teal-900/20 dark:text-teal-400 font-medium">
                                You
                              </Badge>
                            )}
                            {isLeader && (
                              <Badge className="text-[9px] px-1 h-4 bg-purple-100 text-purple-700 dark:bg-purple-900/20 dark:text-purple-400 font-medium">
                                Leader
                              </Badge>
                            )}
                          </p>
                          <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">{member.email}</p>
                        </div>
                      </div>

                      {/* Remove Button for Leader */}
                      {isGroupLeader && !isLeader && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveMember(member._id)}
                          className="h-7 text-xs text-red-500 hover:text-red-700 hover:bg-red-50 px-2 rounded-lg"
                        >
                          Remove
                        </Button>
                      )}
                    </div>

                    {/* Show Submission details if available */}
                    <div className="flex items-center justify-between border-t border-slate-100/50 dark:border-slate-800/50 pt-2 text-[11px]">
                      <span className="text-slate-400 dark:text-slate-500">Details Status:</span>
                      {hasSubmitted ? (
                        <div className="flex items-center gap-1.5">
                          <Badge className="bg-green-50 text-green-700 hover:bg-green-50 border-green-200 dark:bg-green-900/20 dark:text-green-400 dark:border-green-800/30 text-[9px] h-4.5 px-1.5 py-0 flex gap-1 items-center font-medium">
                            <CheckCircle className="w-2.5 h-2.5 text-green-600" /> Submitted
                          </Badge>
                          {detail.department && (
                            <span className="text-slate-500 font-medium">{detail.department}</span>
                          )}
                        </div>
                      ) : (
                        <Badge className="bg-amber-50 text-amber-700 hover:bg-amber-50 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800/30 text-[9px] h-4.5 px-1.5 py-0 flex gap-1 items-center font-medium">
                          <XCircle className="w-2.5 h-2.5 text-amber-600" /> Pending
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };


  const submitMemberDetails = async (
    department: string,
    specialization: string,
    cgpa: string,
    researchAreas: string[],
    researchAreasOther: string,
    isLeaderSubmission = false
  ) => {
    if (!groupId) {
      toast.error('No group found');
      return false;
    }

    const wasLoading = loading;
    if (!wasLoading) setLoading(true);

    try {
      console.log('Submitting member details:', {
        groupId,
        department,
        specialization,
        cgpa,
        researchAreas,
        researchAreasOther,
        isLeaderSubmission,
        userId: user?.id
      });

      const response = await api.post(`/groups/${groupId}/member-details`, {
        department: department.trim(),
        specialization: specialization?.trim() || '',
        cgpa: cgpa,
        researchAreas,
        researchAreasOther: researchAreas.includes('Other') ? researchAreasOther.trim() : undefined
      });

      console.log('Member details response:', response);

      if (response.success) {
        if (!isLeaderSubmission) {
          toast.success('Details submitted successfully!');
        }
        setHasSubmittedDetails(true);
        await fetchMemberDetails(groupId);
        return true;
      } else {
        console.error('Failed to submit details:', response.error);
        if (!isLeaderSubmission) {
          toast.error(response.error?.message || 'Failed to submit details');
        }
        return false;
      }
    } catch (error: any) {
      console.error('Error submitting member details:', error);
      if (!isLeaderSubmission) {
        toast.error(error.message || 'Failed to submit details');
      }
      return false;
    } finally {
      if (!wasLoading) setLoading(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!groupId) return;

    setConfirmConfig({
      isOpen: true,
      title: 'Remove Member',
      message: 'Are you sure you want to remove this member from the group?',
      type: 'warning',
      action: async () => {
        setLoading(true);
        try {
          const response = await api.post(`/groups/${groupId}/remove-member-enhanced`, {
            memberId
          });
          if (response.success) {
            toast.success('Member removed successfully!');
            await fetchExistingGroup();
          } else {
            toast.error(response.error?.message || 'Failed to remove member');
          }
        } catch (error: any) {
          toast.error(error.message || 'Failed to remove member');
        } finally {
          setLoading(false);
        }
      }
    });
  };

  const fetchExistingApplication = async () => {
    try {
      console.log('🔍 Fetching existing applications...');
      const response = await api.get('/applications/my-application');
      console.log('📋 Application response:', response);

      if (response.success && response.data) {
        const apps = Array.isArray(response.data) ? response.data : [response.data];
        console.log('📝 Raw applications:', apps);

        // Show all applications (pending, approved, rejected) so students can see all statuses
        const allApps = apps.filter((app: any) => ['pending', 'approved', 'rejected'].includes(app.status));
        console.log('✅ Filtered applications:', allApps);

        setExistingApplications(allApps);

        if (allApps.length > 0) {
          console.log('🎯 Found existing applications, showing application status view');
        }
      } else {
        console.log('❌ No application data in response');
        setExistingApplications([]);
      }
    } catch (error: any) {
      console.log('⚠️ Error fetching applications:', error);
      if (error.response?.status !== 404) {
        console.error('Unexpected error:', error);
      }
      setExistingApplications([]);
    }
  };

  // Refetch application when group changes or on initial load
  useEffect(() => {
    fetchExistingApplication();
  }, [groupId]);

  // Periodically refresh application status to catch updates from faculty
  useEffect(() => {
    const interval = setInterval(() => {
      console.log('Auto-refreshing application status...');
      fetchExistingApplication();
    }, 15000); // Refresh every 15 seconds to catch status updates faster

    return () => clearInterval(interval);
  }, []);

  // Auto-refresh group data when on group formation or verification step
  useEffect(() => {
    if ((step === 'group-formation' || step === 'verify-members') && groupId) {
      const interval = setInterval(() => {
        fetchExistingGroup();
      }, 3000); // Refresh every 3 seconds

      return () => clearInterval(interval);
    }
  }, [step, groupId]);

  // Auto-refresh member details when on member waiting or verification step
  useEffect(() => {
    if ((step === 'member-waiting' || step === 'verify-members') && groupId) {
      const interval = setInterval(() => {
        console.log('Auto-refreshing member details...');
        fetchMemberDetails(groupId);
      }, 5000); // Refresh every 5 seconds

      return () => clearInterval(interval);
    }
  }, [step, groupId]);

  // Fetch member details immediately when entering verification step
  useEffect(() => {
    if (step === 'verify-members' && groupId) {
      console.log('Entering verification step, fetching member details...');
      fetchMemberDetails(groupId);
    }
  }, [step, groupId]);



  const fetchProjects = async () => {
    if (!eligibleProjectType) return;

    try {
      const response = await api.get('/projects/public', { type: eligibleProjectType });
      if (response.success && response.data) {
        // Filter projects by eligible type
        const filteredProjects = (response.data as any[]).filter(
          (project: any) => project.type === eligibleProjectType
        );
        setProjects(filteredProjects);
      }
    } catch (error) {
      console.error('Error fetching projects:', error);
    }
  };

  const handleChoiceSelection = (type: 'solo' | 'group') => {
    setApplicationType(type);
    if (type === 'solo') {
      setStep('application');
    } else {
      // Check if user is already in a group
      if (groupId) {
        if (isGroupLeader) {
          setStep('application');
        } else if (hasSubmittedDetails) {
          setStep('member-waiting');
        } else {
          setStep('member-details');
        }
      } else {
        setStep('group-formation');
      }
    }
  };

  const handleCreateGroup = async () => {
    if (!eligibleProjectType) {
      toast.error('Unable to determine your project eligibility');
      return;
    }

    setLoading(true);
    try {
      const code = generateGroupCode();
      const response = await api.post('/groups', {
        projectType: eligibleProjectType,
        semester: 'Fall 2025',
        year: 2025,
        groupName: `Group ${code}`
      });

      if (response.success && response.data) {
        const createdGroup = response.data as any;
        setGroupCode(createdGroup.groupCode);
        setGroupId(createdGroup._id);
        setGroupMembers(createdGroup.members || [user]);
        setIsGroupLeader(true);
        toast.success('Group created successfully!');

        // Refetch the group to ensure we have the latest data
        await fetchExistingGroup();

        // Don't automatically redirect - let leader see the code first
        // They can manually click "Continue to Application"
      } else {
        toast.error(response.error?.message || 'Failed to create group');
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to create group');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!groupId) return;

    setConfirmConfig({
      isOpen: true,
      title: 'Delete everything?',
      message: 'This will delete the group AND any pending application. All members will be freed. This action cannot be undone.',
      type: 'danger',
      action: async () => {
        setLoading(true);
        try {
          // If we have a pending application, we might want to revoke it first or ensure the backend handles it.
          // The backend currently deletes member details and group.
          // Let's assume we want to ensure any application is also gone.
          if (existingApplications.length > 0) {
            // For simplicity, we assume one group application at a time.
            const groupApp = existingApplications.find(app => (app.groupId?._id || app.groupId) === groupId);
            if (groupApp) {
              await api.delete(`/applications/${groupApp._id}`);
            }
          }

          const response = await api.delete(`/groups/${groupId}`);
          if (response.success) {
            // Reset all group-related state
            setGroupCode('');
            setGroupId('');
            setGroupMembers([]);
            setMemberDetails([]);
            setIsGroupLeader(false);
            setHasSubmittedDetails(false);
            setApplicationType(null);
            setSelectedProjects([]);
            setExistingApplications([]);

            toast.success('Group and associated applications deleted successfully.');
            setStep('choice');
          } else {
            toast.error(response.error?.message || 'Failed to delete group');
          }
        } catch (error: any) {
          toast.error(error.message || 'Failed to delete group');
        } finally {
          setLoading(false);
        }
      }
    });
  };

  const handleResetForm = () => {
    const uDept = user?.profile?.department || user?.department || '';
    const isUDeptOther = uDept && !DEPARTMENTS.includes(uDept as any);
    
    const uSpec = (user?.profile as any)?.specialisation || (user?.profile as any)?.specialization || user?.specialisation || '';
    const isUSpecOther = uSpec && !SPECIALISATIONS.includes(uSpec as any);

    setFormData({
      department: isUDeptOther ? 'Others' : uDept,
      specialization: isUSpecOther ? 'Others' : uSpec,
      cgpa: 0,
      semester: 1
    });
    setDeptOther(isUDeptOther ? uDept : '');
    setSpecOther(isUSpecOther ? uSpec : '');
    setSelectedProjects([]);
    toast.success('Form cleared successfully');
  };

  const handleLeaveGroup = async () => {
    if (!groupId) return;

    setConfirmConfig({
      isOpen: true,
      title: 'Leave Group?',
      message: 'Are you sure you want to leave this group? You will be able to join another group or apply solo afterward.',
      type: 'warning',
      action: async () => {
        setLoading(true);
        try {
          const response = await api.post(`/groups/${groupId}/leave`);
          if (response.success) {
            // Reset all group-related state
            setGroupCode('');
            setGroupId('');
            setGroupMembers([]);
            setMemberDetails([]);
            setIsGroupLeader(false);
            setHasSubmittedDetails(false);
            setApplicationType(null);
            setSelectedProjects([]);

            toast.success(response.message || 'Successfully left the group');
            setStep('choice');
          } else {
            toast.error(response.error?.message || 'Failed to leave group');
          }
        } catch (error: any) {
          toast.error(error.message || 'Failed to leave group');
        } finally {
          setLoading(false);
        }
      }
    });
  };

  const handleJoinGroup = async () => {
    if (!inputCode || inputCode.length !== 6) {
      toast.error('Please enter a valid 6-character code');
      return;
    }

    if (!eligibleProjectType) {
      toast.error('Unable to determine your project eligibility');
      return;
    }

    setLoading(true);
    try {
      const response = await api.post('/groups/join', {
        groupCode: inputCode.toUpperCase(),
        semester: 'Fall 2025',
        year: 2025,
        projectType: eligibleProjectType
      });

      if (response.success) {
        toast.success('Joined group successfully!');
        // Refetch group data to get updated members
        await fetchExistingGroup();
        // Fetch the group's application if it exists
        await fetchExistingApplication();
        // For members, go to member details submission
        setStep('member-details');
      } else {
        toast.error(response.error?.message || 'Failed to join group');
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to join group');
    } finally {
      setLoading(false);
    }
  };

  const handleProjectSelection = async (projectId: string) => {
    let newSelection = [...selectedProjects];
    if (selectedProjects.includes(projectId)) {
      newSelection = selectedProjects.filter(id => id !== projectId);
    } else if (selectedProjects.length < 3) {
      newSelection = [...selectedProjects, projectId];
    } else {
      toast.error('You can select up to 3 projects only');
      return;
    }

    setSelectedProjects(newSelection);

    // Sync with backend if it's a group leader
    if (applicationType === 'group' && isGroupLeader && groupId) {
      try {
        await api.patch(`/groups/${groupId}/draft-projects`, {
          projectIds: newSelection
        });
      } catch (error) {
        console.error('Failed to sync draft projects:', error);
      }
    }
  };

  const handleProceedToVerification = async () => {
    if (selectedProjects.length === 0) {
      toast.error('Please select at least one project');
      return;
    }

    const resolvedDept = formData.department === 'Others' ? deptOther.trim() : formData.department;
    const resolvedSpec = formData.specialization === 'Others' ? specOther.trim() : formData.specialization;

    if (!resolvedDept) {
      toast.error('Please select or specify your Department');
      return;
    }
    if (!resolvedSpec) {
      toast.error('Please select or specify your Specialization');
      return;
    }
    if (!formData.cgpa) {
      toast.error('CGPA is required');
      return;
    }
    if (researchAreas.length < 1) {
      toast.error('Please select at least 1 research area');
      return;
    }
    if (researchAreas.length > 5) {
      toast.error('You can select a maximum of 5 research areas');
      return;
    }
    if (researchAreas.includes('Other') && !researchAreasOther.trim()) {
      toast.error('Please specify the "Other" research area');
      return;
    }

    // For group applications, go to verification step
    if (applicationType === 'group' && isGroupLeader) {
      // First, save the leader's details as member details
      setLoading(true);
      try {
        console.log('Saving leader details before verification:', {
          department: resolvedDept,
          specialization: resolvedSpec,
          cgpa: formData.cgpa,
          researchAreas
        });

        const success = await submitMemberDetails(
          resolvedDept,
          resolvedSpec,
          formData.cgpa.toString(),
          researchAreas,
          researchAreasOther,
          true
        );
        if (success) {
          console.log('Leader details saved successfully');
          // Refresh member details to include the leader's data
          await fetchMemberDetails(groupId);
          setStep('verify-members');
        } else {
          toast.error('Failed to save your details. Please try again.');
        }
      } catch (error) {
        console.error('Error saving leader details:', error);
        toast.error('Failed to save your details. Please try again.');
      } finally {
        setLoading(false);
      }
    } else if (applicationType === 'group') {
      // For non-leaders in group applications
      setStep('verify-members');
    } else {
      // For solo applications, submit directly
      handleSubmitApplication();
    }
  };

  const handleSubmitApplication = async () => {
    setLoading(true);
    try {
      if (!eligibleProjectType) {
        toast.error('Unable to determine your project eligibility');
        setLoading(false);
        return;
      }

      const resolvedDept = formData.department === 'Others' ? deptOther.trim() : formData.department;
      const resolvedSpec = formData.specialization === 'Others' ? specOther.trim() : formData.specialization;

      if (!resolvedDept) {
        toast.error('Please select or specify your Department');
        setLoading(false);
        return;
      }
      if (!resolvedSpec) {
        toast.error('Please select or specify your Specialization');
        setLoading(false);
        return;
      }
      if (!formData.cgpa) {
        toast.error('CGPA is required');
        setLoading(false);
        return;
      }
      if (researchAreas.length < 1) {
        toast.error('Please select at least 1 research area');
        setLoading(false);
        return;
      }
      if (researchAreas.length > 5) {
        toast.error('You can select a maximum of 5 research areas');
        setLoading(false);
        return;
      }
      if (researchAreas.includes('Other') && !researchAreasOther.trim()) {
        toast.error('Please specify the "Other" research area');
        setLoading(false);
        return;
      }

      console.log('Submitting application:', {
        projectType: eligibleProjectType,
        selectedProjects,
        department: resolvedDept,
        isGroupApplication: applicationType === 'group',
        researchAreas
      });

      // Use the api utility which handles base URL correctly
      const response = await api.post('/applications', {
        projectType: eligibleProjectType,
        selectedProjects: selectedProjects,
        department: resolvedDept,
        stream: resolvedDept, // Use department as stream
        specialization: resolvedSpec,
        cgpa: formData.cgpa || 0,
        semester: formData.semester || 1,
        isGroupApplication: applicationType === 'group',
        researchAreas: researchAreas,
        researchAreasOther: researchAreas.includes('Other') ? researchAreasOther.trim() : undefined
      });

      if (response.success) {
        const applications = Array.isArray(response.data) ? response.data : [response.data];
        toast.success(`${applications.length} application(s) submitted successfully!`);
        setExistingApplications(applications);
      } else {
        const errorMessage = response.error?.message || 'Failed to submit application';
        if (errorMessage.includes('already exists')) {
          toast.error('You have already submitted an application. Refreshing...');
          setTimeout(() => fetchExistingApplication(), 1500);
        } else {
          toast.error(errorMessage);
        }
      }
    } catch (error: any) {
      console.error('Application submission error:', error);
      toast.error(error.message || 'Failed to submit application');
    } finally {
      setLoading(false);
    }
  };

  // Show existing applications if they exist
  console.log('🔍 ApplicationPage: Checking existing applications:', existingApplications);
  if (existingApplications.length > 0) {
    console.log('✅ ApplicationPage: Showing existing applications view');
    return (
      <div className="min-h-screen p-6 max-w-7xl mx-auto space-y-8">
        <div className="w-full flex flex-col">
          <div className="mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-teal-900 to-teal-600 dark:from-teal-100 dark:to-teal-300">
                Your Applications
              </h1>
              <p className="text-slate-500 dark:text-slate-400 mt-1">
                {canApply
                  ? 'Track the status of your project applications'
                  : 'Showing approved applications (application window is closed)'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                onClick={async () => {
                  setIsRefreshing(true);
                  await fetchExistingApplication();
                  setTimeout(() => setIsRefreshing(false), 800);
                }}
                disabled={loading || isRefreshing}
                className="group text-slate-600 hover:text-teal-600 border-slate-200 bg-white dark:bg-slate-900 shadow-sm transition-all"
              >
                <RefreshCw className={`w-4 h-4 mr-2 ${isRefreshing ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              {eligibleProjectType && (
                <Badge className="bg-teal-100 text-teal-700 hover:bg-teal-200 border-teal-200 px-3 py-1.5 text-sm">
                  Eligible for {eligibleProjectType}
                </Badge>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {existingApplications
              .filter((application: any) => {
                // If window is open, show all applications (pending, approved, rejected)
                if (canApply) return true;
                // If window is closed, show approved applications (so students can see their approved projects)
                return application.status === 'approved';
              })
              .map((application: any) => (
                <Card key={application._id} className="h-full flex flex-col border-l-4 border-l-teal-500 hover:shadow-lg transition-all duration-300">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2">
                        {application.groupId ? (
                          <div className="p-2 rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400">
                            <Users className="w-5 h-5" />
                          </div>
                        ) : (
                          <div className="p-2 rounded-lg bg-teal-50 text-teal-600 dark:bg-teal-900/20 dark:text-teal-400">
                            <User className="w-5 h-5" />
                          </div>
                        )}
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          {application.groupId ? 'Group' : 'Solo'}
                        </span>
                      </div>
                      {application.groupId?.members && (
                        <div className="flex -space-x-2">
                          {application.groupId.members.slice(0, 3).map((member: any) => (
                            <div
                              key={member._id}
                              className="w-6 h-6 rounded-full border-2 border-white dark:border-slate-900 bg-teal-100 dark:bg-teal-900 flex items-center justify-center text-[8px] font-bold text-teal-700 dark:text-teal-300"
                              title={member.name}
                            >
                              {(member.name || 'U').charAt(0).toUpperCase()}
                            </div>
                          ))}
                        </div>
                      )}
                      <Badge variant={
                        application.status === 'approved' ? 'success' :
                          application.status === 'rejected' ? 'error' : 'secondary'
                      } className={
                        application.status === 'approved' ? 'bg-green-100 text-green-700 hover:bg-green-100 border-green-200' :
                          application.status === 'rejected' ? 'bg-red-100 text-red-700 hover:bg-red-100 border-red-200' :
                            'bg-slate-100 text-slate-700 hover:bg-slate-100 border-slate-200'
                      }>
                        {application.status.charAt(0).toUpperCase() + application.status.slice(1)}
                      </Badge>
                    </div>
                    <CardTitle className="mt-4 text-lg line-clamp-1 leading-tight">
                      {application.projectId?.title || 'Project Title'}
                    </CardTitle>
                    <CardDescription className="line-clamp-2 min-h-[2.5em]">
                      {application.projectId?.brief}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex-grow pt-0">
                    <div className="space-y-3 text-sm mt-4">
                      <div className="flex justify-between items-center py-2 border-b border-slate-50 dark:border-slate-800">
                        <span className="text-slate-500">Department</span>
                        <span className="font-medium text-slate-900 dark:text-slate-100">{application.department}</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-slate-50 dark:border-slate-800">
                        <span className="text-slate-500">Submitted</span>
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {new Date(application.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      {application.reviewedAt && (
                        <div className="flex justify-between items-center py-2 border-b border-slate-50 dark:border-slate-800">
                          <span className="text-slate-500">Reviewed</span>
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {new Date(application.reviewedAt).toLocaleDateString()}
                          </span>
                        </div>
                      )}
                    </div>
                  </CardContent>
                  <CardFooter className="bg-slate-50/50 dark:bg-slate-900/50 pt-4 flex flex-col gap-3">
                    {application.status === 'approved' && application.projectId?.facultyName ? (
                      <div className="w-full flex items-center gap-2 p-2 bg-green-50/50 border border-green-100 rounded-lg">
                        <CheckCircle className="w-4 h-4 text-green-600" />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-green-700 font-medium">Assigned Faculty</p>
                          <p className="text-sm text-green-900 truncate font-semibold">{application.projectId.facultyName}</p>
                        </div>
                      </div>
                    ) : application.status === 'pending' ? (
                      <div className="w-full flex items-center gap-2 p-2 bg-amber-50/50 border border-amber-100 rounded-lg">
                        <Info className="w-4 h-4 text-amber-600" />
                        <p className="text-xs text-amber-700 font-medium italic">Pending faculty review...</p>
                      </div>
                    ) : (
                      <div className="w-full flex items-center gap-2 p-2 bg-red-50/50 border border-red-100 rounded-lg">
                        <XCircle className="w-4 h-4 text-red-600" />
                        <p className="text-xs text-red-700 font-medium italic">Application was rejected</p>
                      </div>
                    )}

                    <div className="w-full grid grid-cols-2 gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9 text-xs font-medium"
                        onClick={() => setSelectedApplication(application)}
                      >
                        <Eye className="w-3.5 h-3.5 mr-1.5" /> View
                      </Button>
                      {application.status === 'pending' && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-9 text-xs font-medium text-red-600 hover:text-red-700 hover:bg-red-50 border-slate-200"
                          onClick={() => handleRevokeApplication(application._id)}
                          disabled={loading}
                        >
                          <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Revoke
                        </Button>
                      )}
                    </div>
                  </CardFooter>
                </Card>
              ))}
          </div>

          {/* Modal for viewing application details */}
          <Dialog open={!!selectedApplication} onOpenChange={(open) => !open && setSelectedApplication(null)}>
            <DialogContent className="max-w-2xl overflow-hidden p-0 border-teal-200 dark:border-teal-800">
              {selectedApplication && (
                <>
                  <div className="bg-teal-600 p-6 text-white">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="p-2 bg-white/20 rounded-lg backdrop-blur-sm">
                        <FileText className="w-6 h-6 text-white" />
                      </div>
                      <div>
                        <DialogTitle className="text-xl font-bold text-white">Application Details</DialogTitle>
                        <DialogDescription className="text-teal-100">
                          Submitted on {new Date(selectedApplication.createdAt).toLocaleDateString()}
                        </DialogDescription>
                      </div>
                    </div>
                    <Badge className={`
                      px-3 py-1 text-xs font-bold uppercase
                      ${selectedApplication.status === 'approved' ? 'bg-green-500 text-white' :
                        selectedApplication.status === 'rejected' ? 'bg-red-500 text-white' : 'bg-amber-500 text-white'}
                    `}>
                      {selectedApplication.status}
                    </Badge>
                  </div>

                  <div className="p-6 space-y-6 max-h-[60vh] overflow-y-auto custom-scrollbar">
                    {/* Project Section */}
                    <div className="space-y-3">
                      <h4 className="text-sm font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                        <LayoutGrid className="w-4 h-4" /> Project Information
                      </h4>
                      <div className="p-4 rounded-xl border border-slate-100 bg-slate-50 dark:bg-slate-900 dark:border-slate-800">
                        <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-2">
                          {selectedApplication.projectId?.title}
                        </h3>
                        <p className="text-slate-600 dark:text-slate-400 text-sm mb-4 leading-relaxed">
                          {selectedApplication.projectId?.brief}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Badge variant="secondary" className="bg-teal-50 text-teal-700 border-teal-100">
                            {selectedApplication.projectId?.facultyName}
                          </Badge>
                          <Badge variant="outline">
                            {selectedApplication.projectId?.department}
                          </Badge>
                        </div>
                      </div>
                    </div>

                    {/* Applicant Information */}
                    {/* Team Details showing group mates */}
                    {selectedApplication.groupId && (
                      <div className="bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-100 dark:border-slate-800">
                        <h4 className="font-bold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
                          <Users className="w-4 h-4 text-teal-600" /> Team Members
                        </h4>
                        <div className="space-y-2">
                          {selectedApplication.groupId.members?.map((member: any) => (
                            <div key={member._id} className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                              <div className="flex items-center gap-2">
                                <div className="w-6 h-6 rounded-full bg-teal-100 dark:bg-teal-900/30 flex items-center justify-center text-[10px] font-bold text-teal-700">
                                  {(member.name || 'U').charAt(0).toUpperCase()}
                                </div>
                                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{member.name || 'Unknown'}</span>
                                {member._id === selectedApplication.groupId.leaderId && (
                                  <Badge className="text-[8px] h-3 px-1 bg-teal-50 text-teal-600 border-teal-100">Leader</Badge>
                                )}
                              </div>
                              <span className="text-[10px] text-slate-400">{member.email}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-slate-400 uppercase">Application Type</p>
                        <p className="text-sm font-medium flex items-center gap-2">
                          {selectedApplication.groupId ? (
                            <><Users className="w-4 h-4 text-blue-500" /> Group Application</>
                          ) : (
                            <><User className="w-4 h-4 text-teal-500" /> Solo Application</>
                          )}
                        </p>
                      </div>
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-slate-400 uppercase">Department</p>
                        <p className="text-sm font-medium">{selectedApplication.department}</p>
                      </div>
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-slate-400 uppercase">Specialization</p>
                        <p className="text-sm font-medium">{selectedApplication.specialization || 'Not specified'}</p>
                      </div>
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-slate-400 uppercase">CGPA on Submission</p>
                        <p className="text-sm font-medium">{selectedApplication.cgpa || 'N/A'}</p>
                      </div>
                    </div>

                    {/* Rejection Reason if any */}
                    {selectedApplication.status === 'rejected' && selectedApplication.metadata?.rejectionReason && (
                      <div className="p-4 rounded-xl bg-red-50 border border-red-100 dark:bg-red-900/10 dark:border-red-900/20">
                        <h4 className="text-sm font-bold text-red-900 dark:text-red-400 mb-1 flex items-center gap-2">
                          <Info className="w-4 h-4" /> Rejection Reason
                        </h4>
                        <p className="text-sm text-red-800 dark:text-red-300 italic">
                          "{selectedApplication.metadata.rejectionReason}"
                        </p>
                      </div>
                    )}
                  </div>

                  <DialogFooter className="p-6 bg-slate-50/50 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800">
                    {selectedApplication.status === 'pending' && (
                      <Button
                        variant="destructive"
                        className="mr-auto"
                        onClick={() => {
                          handleRevokeApplication(selectedApplication._id);
                          setSelectedApplication(null);
                        }}
                      >
                        <Trash2 className="w-4 h-4 mr-2" /> Revoke Application
                      </Button>
                    )}
                    <Button variant="outline" onClick={() => setSelectedApplication(null)}>
                      Close
                    </Button>
                  </DialogFooter>
                </>
              )}
            </DialogContent>
          </Dialog>
        </div>
      </div >
    );
  }

  // Show loading state while initializing
  console.log('🔄 ApplicationPage: Loading state check:', { initializing, windowLoading, eligibleProjectType, existingApplicationsLength: existingApplications.length });

  if (initializing || windowLoading || !eligibleProjectType) {
    console.log('⏳ ApplicationPage: Showing loading state');
    return null; // Parent Suspense / PageLoader handles the initial skeleton
  }

  // Check if window is open - but only show closed message if no existing applications OR no approved applications
  const hasApprovedApplications = existingApplications.some((app: any) => app.status === 'approved');
  console.log('🪟 ApplicationPage: Window check:', {
    eligibleProjectType,
    canApply,
    existingApplicationsLength: existingApplications.length,
    hasApprovedApplications
  });

  if (eligibleProjectType && !canApply && existingApplications.length === 0) {
    console.log('🚫 ApplicationPage: Window closed and no existing applications, showing closed message');
    return (
      <div className="w-full flex flex-col items-center justify-center -m-8 h-[calc(100vh-4rem)] lg:h-[calc(100vh-5rem)] overflow-hidden bg-transparent">
        <ApplicationEmptyState
          title="Applications Closed"
          subtitle={`${eligibleProjectType} Applications`}
          description="The application window is currently closed."
          subDescription="Please wait for the window to open. Come back later."
          theme="teal"
          icon={FileText}
        />
      </div>
    );
  }

  console.log('🎯 ApplicationPage: Showing main application interface');

  // Steps definition for progress indicator
  const getSteps = () => {
    if (applicationType === 'solo') {
      return [
        { id: 'choice', label: 'Type' },
        { id: 'application', label: 'Form' }
      ];
    }
    if (applicationType === 'group') {
      if (isGroupLeader) {
        return [
          { id: 'choice', label: 'Type' },
          { id: 'group-formation', label: 'Team' },
          { id: 'application', label: 'Form' },
          { id: 'verify-members', label: 'Review' }
        ];
      } else {
        return [
          { id: 'choice', label: 'Type' },
          { id: 'group-formation', label: 'Team' },
          { id: 'member-details', label: 'Details' },
          { id: 'member-waiting', label: 'Status' }
        ];
      }
    }
    return [{ id: 'choice', label: 'Type' }];
  };

  const steps = getSteps();

  const getCurrentStepIndex = () => {
    return steps.findIndex(s => s.id === step);
  };

  if (step === 'choice' && !groupId) {
    return (
      <div className="w-full min-h-[calc(100vh-12rem)] flex flex-col items-center justify-center p-4">
        <div className="max-w-4xl w-full space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="text-center space-y-3">
            <h1 className="text-4xl font-extrabold bg-clip-text text-transparent bg-gradient-to-r from-teal-900 to-teal-600 dark:from-teal-100 dark:to-teal-300">
              Project Application
            </h1>
            <p className="text-slate-500 dark:text-slate-400 font-medium text-lg">
              Choose your preferred application type for {eligibleProjectType}
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-8 max-w-3xl mx-auto w-full pt-4">
            <Card
              className="cursor-pointer hover:border-teal-500 hover:shadow-xl hover:-translate-y-1 transition-all duration-300 group relative overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              onClick={() => handleChoiceSelection('solo')}
            >
              <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                <User className="w-24 h-24 text-teal-600" />
              </div>
              <CardHeader className="pb-4">
                <div className="w-12 h-12 rounded-xl bg-teal-50 dark:bg-teal-900/20 text-teal-600 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                  <User className="w-6 h-6" />
                </div>
                <CardTitle className="text-2xl font-bold">Solo Application</CardTitle>
                <CardDescription className="text-slate-500 mt-1">Work independently on your project</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-400">
                  <li className="flex items-center gap-2"><CheckCircle className="w-4 h-4 text-teal-500 shrink-0" /> Direct submission</li>
                  <li className="flex items-center gap-2"><CheckCircle className="w-4 h-4 text-teal-500 shrink-0" /> Independent grading</li>
                  <li className="flex items-center gap-2"><CheckCircle className="w-4 h-4 text-teal-500 shrink-0" /> Faster process</li>
                </ul>
              </CardContent>
            </Card>

            <Card
              className="cursor-pointer hover:border-teal-500 hover:shadow-xl hover:-translate-y-1 transition-all duration-300 group relative overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              onClick={() => handleChoiceSelection('group')}
            >
              <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                <Users className="w-24 h-24 text-teal-600" />
              </div>
              <CardHeader className="pb-4">
                <div className="w-12 h-12 rounded-xl bg-teal-50 dark:bg-teal-900/20 text-teal-600 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                  <Users className="w-6 h-6" />
                </div>
                <CardTitle className="text-2xl font-bold">Group Application</CardTitle>
                <CardDescription className="text-slate-500 mt-1">Collaborate with 2-3 team members</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-400">
                  <li className="flex items-center gap-2"><CheckCircle className="w-4 h-4 text-teal-500 shrink-0" /> Team collaboration</li>
                  <li className="flex items-center gap-2"><CheckCircle className="w-4 h-4 text-teal-500 shrink-0" /> Shared responsibility</li>
                  <li className="flex items-center gap-2"><CheckCircle className="w-4 h-4 text-teal-500 shrink-0" /> Complex projects</li>
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-teal-900 to-teal-600 dark:from-teal-100 dark:to-teal-300">
              Project Application
            </h1>
            <p className="text-slate-500 dark:text-slate-400 mt-1">
              Apply for your preferred {eligibleProjectType} projects
            </p>
          </div>
          {eligibleProjectType && (
            <Badge className="bg-teal-100 text-teal-700 hover:bg-teal-200 border-teal-200 px-4 py-1.5 text-sm h-auto self-start md:self-auto">
              Eligible for {eligibleProjectType}
            </Badge>
          )}
        </div>

        {/* Custom Progress Stepper */}
        {!groupId && step === 'choice' ? null : (
          <div className="w-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm mb-8 overflow-x-auto">
            <div className="flex items-center justify-between min-w-[300px]">
              {steps.map((s, idx) => {
                const isCompleted = getCurrentStepIndex() > idx;
                const isCurrent = getCurrentStepIndex() === idx;

                return (
                  <div key={s.id} className="flex items-center flex-1 last:flex-none">
                    <div className={`flex items-center gap-2 ${isCurrent ? 'text-teal-600 font-bold' : isCompleted ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400'}`}>
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm border-2 transition-colors
                         ${isCurrent ? 'border-teal-600 bg-teal-50 text-teal-600' :
                          isCompleted ? 'border-teal-500 bg-teal-500 text-white' :
                            'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'}`}>
                        {isCompleted ? <CheckCircle className="w-4 h-4" /> : idx + 1}
                      </div>
                      <span className="hidden sm:inline whitespace-nowrap">{s.label}</span>
                    </div>
                    {idx < steps.length - 1 && (
                      <div className={`h-0.5 flex-1 mx-4 transition-colors ${isCompleted ? 'bg-teal-500' : 'bg-slate-200 dark:bg-slate-700'}`} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 1.5: Landing Page for Existing Group Members */}
        {step === 'choice' && groupId && (
          <div className="w-full">
            <Card className="border-teal-200 dark:border-teal-800 shadow-md">
              <CardHeader className="bg-teal-50/50 dark:bg-teal-900/10 border-b border-teal-100 dark:border-teal-800/50 pb-8">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-2xl text-teal-900 dark:text-teal-100">You're in a Group!</CardTitle>
                    <CardDescription>
                      You are currently part of an active group.
                    </CardDescription>
                  </div>
                  <Badge variant={isGroupLeader ? 'default' : 'secondary'} className={isGroupLeader ? "bg-teal-600" : ""}>
                    {isGroupLeader ? 'Group Leader' : 'Member'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="pt-8">
                <div className="mb-8 p-6 bg-gradient-to-r from-slate-50 to-white dark:from-slate-900 dark:to-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl">
                  <div className="flex items-center gap-4">
                    <div className="p-3 bg-teal-100 text-teal-600 rounded-lg">
                      <Users className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="text-sm text-slate-500 font-medium uppercase tracking-wider">Group Code</p>
                      <p className="text-3xl font-mono font-bold text-slate-900 dark:text-slate-100 tracking-widest">
                        {formatGroupCode(groupCode)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="font-semibold text-lg flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      Team Members <Badge variant="outline">{groupMembers.length}</Badge>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        fetchExistingGroup();
                        toast.success('Member list updated');
                      }}
                      className="text-teal-600 hover:text-teal-700 hover:bg-teal-50"
                      disabled={loading}
                    >
                      <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
                      Refresh
                    </Button>
                  </h3>
                  <div className="grid gap-3">
                    {groupMembers.map((member: any, index: number) => (
                      <div key={member._id || index} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-teal-200 dark:hover:border-teal-800 transition-colors flex items-center justify-between group">
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 font-bold border border-slate-200 dark:border-slate-700">
                            {member.name?.charAt(0).toUpperCase() || 'U'}
                          </div>
                          <div>
                            <p className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2">
                              {member.name || 'Unknown'}
                              {member._id === user?.id && <Badge variant="secondary" className="text-xs h-5">You</Badge>}
                              {isGroupLeader && member._id === user?.id && <Badge className="bg-purple-100 text-purple-700 hover:bg-purple-200 border-purple-200 text-xs h-5">Leader</Badge>}
                            </p>
                            <p className="text-sm text-slate-500">{member.email || 'No email'}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
              <CardFooter className="bg-slate-50/50 dark:bg-slate-900/50 p-6 flex gap-4">
                {!isGroupLeader && (
                  <Button
                    variant="destructive"
                    onClick={handleLeaveGroup}
                    disabled={loading}
                    className="h-12 px-6"
                  >
                    Leave Group
                  </Button>
                )}
                {isGroupLeader && (
                  <Button
                    variant="destructive"
                    onClick={handleDeleteGroup}
                    disabled={loading}
                    className="h-12 px-6"
                  >
                    Delete Group
                  </Button>
                )}
                <Button
                  onClick={() => {
                    if (isGroupLeader) {
                      setStep('application');
                    } else if (hasSubmittedDetails) {
                      setStep('member-waiting');
                    } else {
                      setStep('member-details');
                    }
                    setApplicationType('group');
                  }}
                  className="flex-1 h-12 text-lg bg-teal-600 hover:bg-teal-700 text-white shadow-lg shadow-teal-200 dark:shadow-none"
                >
                  Continue Application <ChevronRight className="ml-2 w-5 h-5" />
                </Button>
              </CardFooter>
            </Card>
          </div>
        )}

        {/* Step 2: Group Formation */}
        {step === 'group-formation' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-2xl mx-auto"
          >
            {!groupAction ? (
              <div className="grid md:grid-cols-2 gap-6">
                <Card
                  className="cursor-pointer hover:border-teal-500 hover:shadow-lg transition-all duration-300 text-center py-8"
                  onClick={() => setGroupAction('create')}
                >
                  <CardContent className="flex flex-col items-center gap-4">
                    <div className="p-4 bg-teal-50 rounded-full text-teal-600">
                      <UserPlus className="w-8 h-8" />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">Create Group</h3>
                      <p className="text-sm text-slate-500 mt-2">Generate a unique code and invite others</p>
                    </div>
                  </CardContent>
                </Card>

                <Card
                  className="cursor-pointer hover:border-teal-500 hover:shadow-lg transition-all duration-300 text-center py-8"
                  onClick={() => setGroupAction('join')}
                >
                  <CardContent className="flex flex-col items-center gap-4">
                    <div className="p-4 bg-teal-50 rounded-full text-teal-600">
                      <Users className="w-8 h-8" />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">Join Group</h3>
                      <p className="text-sm text-slate-500 mt-2">Enter a code to join an existing team</p>
                    </div>
                  </CardContent>
                </Card>
              </div>
            ) : (
              <Card className="border-teal-200 dark:border-teal-800 shadow-lg">
                <CardHeader>
                  <CardTitle className="text-center text-2xl">
                    {groupAction === 'create' ? 'Create New Group' : 'Join Existing Group'}
                  </CardTitle>
                  <CardDescription className="text-center">
                    {groupAction === 'create' ? 'Get your team started' : 'Enter the code shared by your leader'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {groupAction === 'create' && (
                    <div className="text-center space-y-6">
                      {!groupCode ? (
                        <div className="py-8 flex flex-col items-center gap-4">
                          <Button
                            onClick={handleCreateGroup}
                            disabled={loading}
                            size="lg"
                            className="bg-teal-600 hover:bg-teal-700 text-white min-w-[200px]"
                          >
                            {loading ? <Loader2 className="animate-spin mr-2" /> : 'Generate Group Code'}
                          </Button>
                          <Button
                            variant="ghost"
                            onClick={() => setGroupAction(null)}
                            disabled={loading}
                            className="w-full max-w-[200px]"
                          >
                            Back
                          </Button>
                        </div>
                      ) : (
                        <div className="space-y-6 animate-in fade-in zoom-in duration-300">
                          <div className="p-6 bg-slate-50 dark:bg-slate-900 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                            <p className="text-sm text-slate-500 mb-2 uppercase tracking-wide">Your Group Code</p>
                            <p className="text-4xl font-mono font-bold text-teal-600 tracking-[0.2em]">{formatGroupCode(groupCode)}</p>
                          </div>

                          {/* Joined Members List */}
                          {groupMembers.length > 0 && (
                            <div className="text-left border border-slate-100 dark:border-slate-800 rounded-xl p-4 bg-slate-50/30 dark:bg-slate-900/30">
                              <p className="text-xs font-bold text-slate-400 dark:text-slate-505 uppercase tracking-wider mb-3">Joined Members ({groupMembers.length}/4)</p>
                              <div className="space-y-2">
                                {groupMembers.map((member: any, index: number) => {
                                  const isLeader = groupData?.leaderId?._id === member._id || groupData?.leaderId === member._id || groupData?.leaderId?._id === member.id || groupData?.leaderId === member.id;
                                  return (
                                    <div key={member._id || index} className="flex items-center justify-between p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
                                      <div className="flex items-center gap-3">
                                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white
                                          ${isLeader ? 'bg-purple-600' : 'bg-teal-600'}
                                        `}>
                                          {(member.name || 'U').charAt(0).toUpperCase()}
                                        </div>
                                        <div>
                                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                                            {member.name || 'Unknown'}
                                            {isLeader && (
                                              <Badge className="text-[8px] h-3.5 px-1 bg-purple-100 text-purple-700 dark:bg-purple-900/20 dark:text-purple-400 font-medium">Leader</Badge>
                                            )}
                                          </p>
                                          <p className="text-[10px] text-slate-400 dark:text-slate-500">{member.email}</p>
                                        </div>
                                      </div>
                                      {/* Allow leader to remove other members here */}
                                      {!isLeader && (
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => handleRemoveMember(member._id)}
                                          className="h-7 text-xs text-red-500 hover:text-red-700 hover:bg-red-50 px-2 rounded-lg"
                                        >
                                          Remove
                                        </Button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <p className="text-sm text-slate-600">
                            Share this code with your team members (2-3 members total)
                          </p>
                          <div className="flex gap-4 justify-center pt-4">
                            <Button variant="ghost" onClick={handleDeleteGroup} className="text-red-500 hover:text-red-600 hover:bg-red-50">
                              Cancel
                            </Button>
                            <Button onClick={() => setStep('application')} className="bg-teal-600 hover:bg-teal-700 text-white">
                              Continue <ArrowRight className="ml-2 w-4 h-4" />
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {groupAction === 'join' && (
                    <div className="max-w-sm mx-auto space-y-4">
                      <div className="relative group">
                        <Label className="text-center block text-slate-500 font-medium uppercase tracking-wider text-xs mb-4">Enter 6-Character Code</Label>
                        <div className="flex justify-center gap-2 pointer-events-none">
                          {[...Array(6)].map((_, i) => (
                            <div
                              key={i}
                              className={`w-12 h-16 border-2 rounded-xl flex items-center justify-center text-3xl font-mono font-bold transition-all duration-200
                                ${inputCode[i] ? 'border-teal-500 bg-teal-50/50 text-teal-600 shadow-sm' : 'border-slate-200 bg-slate-50 text-slate-300'}
                                ${inputCode.length === i ? 'border-teal-400 ring-4 ring-teal-50 shadow-md' : ''}
                              `}
                            >
                              {inputCode[i] || ''}
                            </div>
                          ))}
                        </div>
                        <Input
                          type="text"
                          value={inputCode}
                          onChange={(e) => {
                            const rawValue = e.target.value;
                            const cleanValue = rawValue.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6);
                            setInputCode(cleanValue);
                          }}
                          onPaste={(e) => {
                            e.preventDefault();
                            const pasteData = e.clipboardData.getData('text');
                            const cleanValue = pasteData.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6);
                            setInputCode(cleanValue);
                          }}
                          maxLength={6}
                          className="absolute inset-0 opacity-0 cursor-text w-full h-full"
                          autoFocus
                        />
                      </div>
                      <Button
                        onClick={handleJoinGroup}
                        disabled={loading || inputCode.length !== 6}
                        className="w-full h-12 bg-teal-600 hover:bg-teal-700 text-white shadow-lg shadow-teal-200 dark:shadow-none transition-all"
                      >
                        {loading ? <Loader2 className="animate-spin mr-2" /> : 'Join Group'}
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => setGroupAction(null)}
                        className="w-full"
                      >
                        Back
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Back Button for Choice Step */}
            {!groupCode && !groupAction && (
              <div className="mt-6 text-center">
                <Button variant="link" onClick={() => setStep('choice')} className="text-slate-500">
                  Back to specifiction choice
                </Button>
              </div>
            )}
          </motion.div>
        )}

        {/* Step 3: Member Details Submission */}
        {step === 'member-details' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="grid grid-cols-1 lg:grid-cols-3 gap-8 max-w-5xl mx-auto"
          >
            <div className="lg:col-span-2">
              <Card className="border-teal-200 dark:border-teal-800 shadow-xl">
                <div className="bg-teal-600 p-6 text-white flex items-center justify-between sticky top-0 z-10">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-white/20 rounded-lg backdrop-blur-sm">
                      <GraduationCap className="w-6 h-6 text-white" />
                    </div>
                    <div className="hidden sm:block">
                      <h2 className="text-xl font-bold font-display">Additional Details</h2>
                      <p className="text-teal-100 text-sm">We need some academic info to proceed</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleLeaveGroup}
                      className="h-9 px-3 text-white hover:bg-white/10 gap-2 font-medium"
                    >
                      <LogOut className="w-4 h-4" /> Leave
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={async () => {
                        setIsRefreshing(true);
                        await fetchExistingGroup();
                        setTimeout(() => setIsRefreshing(false), 800);
                        toast.success('Group data refreshed');
                      }}
                      className="h-10 w-10 text-white hover:bg-white/10"
                      title="Sync Form"
                    >
                      <RefreshCw className={`w-5 h-5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    </Button>
                  </div>
                </div>
                <CardContent className="pt-8">
                  {groupCode && (
                    <div className="mb-6 flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-900 rounded-lg">
                      <span className="text-sm text-slate-500">Group Code</span>
                      <span className="font-mono font-bold text-teal-600">{formatGroupCode(groupCode)}</span>
                    </div>
                  )}

                  <form onSubmit={async (e) => {
                    e.preventDefault();
                    const resolvedDept = memberDept === 'Others' ? memberDeptOther.trim() : memberDept;
                    const resolvedSpec = memberSpec === 'Others' ? memberSpecOther.trim() : memberSpec;

                    if (!resolvedDept) {
                      toast.error('Department is required');
                      return;
                    }
                    if (!resolvedSpec) {
                      toast.error('Specialization is required');
                      return;
                    }
                    if (!memberCgpa) {
                      toast.error('CGPA is required');
                      return;
                    }
                    if (memberResearchAreas.length < 1) {
                      toast.error('Please select at least 1 research area');
                      return;
                    }
                    if (memberResearchAreas.length > 5) {
                      toast.error('You can select a maximum of 5 research areas');
                      return;
                    }
                    if (memberResearchAreas.includes('Other') && !memberResearchAreasOther.trim()) {
                      toast.error('Please specify the "Other" research area');
                      return;
                    }

                    if (await submitMemberDetails(
                      resolvedDept,
                      resolvedSpec,
                      memberCgpa,
                      memberResearchAreas,
                      memberResearchAreasOther
                    )) {
                      setStep('member-waiting');
                    }
                  }} className="space-y-6">

                    <div className="grid md:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <Label>Department</Label>
                        <Input
                          value={memberDept === 'Others' ? (memberDeptOther || 'Others') : (memberDept || 'Not Onboarded')}
                          readOnly
                          disabled
                          className="h-11 rounded-lg bg-slate-100/80 border-slate-200 cursor-not-allowed"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>CGPA <span className="text-red-500">*</span></Label>
                        <Input
                          value={memberCgpa}
                          onChange={(e) => setMemberCgpa(e.target.value)}
                          type="number"
                          step="0.01"
                          min="0"
                          max="10"
                          required
                          placeholder="e.g. 9.5"
                          className="h-11"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label>Specialization</Label>
                      <Input
                        value={memberSpec === 'Others' ? (memberSpecOther || 'Others') : (memberSpec || 'Not Onboarded')}
                        readOnly
                        disabled
                        className="h-11 rounded-lg bg-slate-100/80 border-slate-200 cursor-not-allowed"
                      />
                    </div>

                    {/* Member Research Areas Section */}
                    <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                      <div>
                        <Label className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                          Research Areas <span className="text-red-500">*</span>
                          <span className="text-xs font-normal text-slate-500">
                            (Select between 1 and 5 areas)
                          </span>
                        </Label>
                        <p className="text-xs text-slate-500 mt-1">
                          Identify the technical domains you are interested in.
                        </p>
                      </div>

                      <MultiSelect
                        selected={memberResearchAreas}
                        onChange={setMemberResearchAreas}
                        options={RESEARCH_AREAS_OPTIONS}
                        placeholder="Select research areas (1-5)..."
                        maxSelections={5}
                      />

                      {memberResearchAreas.includes('Other') && (
                        <div className="space-y-2 mt-4 animate-in fade-in slide-in-from-top-1 duration-200">
                          <Label htmlFor="memberResearchAreasOther" className="text-sm font-semibold">
                            Please specify "Other" Research Area <span className="text-red-500">*</span>
                          </Label>
                          <Input
                            id="memberResearchAreasOther"
                            value={memberResearchAreasOther}
                            onChange={(e) => setMemberResearchAreasOther(e.target.value.slice(0, 80))}
                            placeholder="Specify custom research area (max 80 characters)"
                            maxLength={80}
                            className="h-11"
                            required
                          />
                          <div className="text-right text-xs text-slate-400">
                            {memberResearchAreasOther.length}/80 characters
                          </div>
                        </div>
                      )}
                    </div>

                    <Button
                      type="submit"
                      className="w-full bg-teal-600 hover:bg-teal-700 text-white h-11 font-bold shadow-md"
                      disabled={loading}
                    >
                      {loading ? <Loader2 className="animate-spin mr-2" /> : 'Submit Details'}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
            <div className="lg:col-span-1">
              {renderGroupMembersPanel()}
            </div>
          </motion.div>
        )}        {step === 'member-waiting' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="grid grid-cols-1 lg:grid-cols-3 gap-8 max-w-5xl mx-auto"
          >
            <div className="lg:col-span-2">
              <Card className="border-teal-200 dark:border-teal-800 shadow-xl overflow-hidden">
                <div className="bg-teal-600 p-8 text-center text-white relative">
                  <div className="absolute top-4 right-4 flex gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-9 px-3 text-white hover:bg-white/10 gap-2 font-medium"
                      onClick={handleLeaveGroup}
                    >
                      <LogOut className="w-4 h-4" /> Leave
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={async () => {
                        setIsRefreshing(true);
                        await Promise.all([fetchExistingGroup(), fetchExistingApplication()]);
                        setTimeout(() => setIsRefreshing(false), 800);
                        toast.success('Status updated');
                      }}
                      className="h-10 w-10 text-white hover:bg-white/10"
                      title="Refresh Now"
                    >
                      <RefreshCw className={`w-5 h-5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    </Button>
                  </div>
                  <div className="w-16 h-16 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-4 backdrop-blur-sm">
                    <CheckCircle className="w-8 h-8 text-white" />
                  </div>
                  <h2 className="text-2xl font-bold">You're All Set!</h2>
                  <p className="text-teal-100 mt-2 max-w-md mx-auto">
                    Your details have been submitted. Your group leader is now selecting projects and finalizing the application.
                  </p>
                </div>

                <CardContent className="p-8">
                  <div className="mb-8">
                    <h3 className="font-semibold text-lg mb-4 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
                        <LayoutGrid className="w-5 h-5 text-teal-600" />
                        {groupData?.draftProjects?.length > 0 ? "Leader's Draft Selection" : 'Available Projects'}
                      </div>
                      {groupData?.draftProjects?.length > 0 && (
                        <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100 border-amber-200 animate-pulse flex gap-1.5 items-center">
                          <Loader2 className="w-3 h-3 animate-spin" /> Selection in Progress
                        </Badge>
                      )}
                    </h3>

                    <div
                      className="grid gap-4 max-h-[400px] overflow-y-auto pr-2 overscroll-contain relative z-20 pointer-events-auto custom-scrollbar"
                      data-lenis-prevent="true"
                      onWheel={(e) => {
                        e.stopPropagation();
                      }}
                    >
                      {groupData?.draftProjects?.length > 0 ? (
                        groupData.draftProjects.map((project: any, idx: number) => (
                          <div key={project._id} className="p-4 rounded-xl border border-teal-100 bg-teal-50/20 dark:bg-teal-900/10 flex gap-4 transition-all hover:bg-teal-50/40">
                            <div className="w-8 h-8 rounded-full bg-teal-600 text-white flex items-center justify-center text-xs font-bold shadow-md flex-shrink-0">
                              {idx + 1}
                            </div>
                            <div className="flex-1">
                              <h4 className="font-bold text-slate-900 dark:text-teal-100 mb-1 leading-tight">{project.title}</h4>
                              <p className="text-[11px] text-slate-500 mb-3 line-clamp-2 leading-relaxed">{project.brief}</p>
                              <div className="flex flex-wrap gap-2">
                                <Badge variant="outline" className="bg-white/50 border-teal-100 text-[9px] h-4.5 py-0">
                                  {project.facultyName}
                                </Badge>
                                <Badge variant="secondary" className="bg-slate-100 text-slate-600 text-[9px] h-4.5 py-0 font-medium">
                                  {project.department}
                                </Badge>
                              </div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <>
                          {projects.length === 0 ? (
                            <div className="text-center py-12 border-2 border-dashed border-slate-200 rounded-xl">
                              <p className="text-slate-500">No projects listed yet.</p>
                            </div>
                          ) : (
                            projects.map(project => (
                              <div key={project._id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
                                <h4 className="font-bold text-slate-900 dark:text-slate-100 mb-1">{project.title}</h4>
                                <p className="text-sm text-slate-500 mb-3 line-clamp-2">{project.brief}</p>
                                <div className="flex flex-wrap gap-2 text-xs">
                                  <Badge variant="outline" className="bg-white">
                                    {project.facultyName}
                                  </Badge>
                                  <Badge variant="secondary">
                                    {project.department}
                                  </Badge>
                                </div>
                              </div>
                            ))
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end items-center border-t border-slate-100 dark:border-slate-800 pt-6">
                    <p className="text-xs text-slate-400 italic">
                      Waiting for leader to submit...
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
            <div className="lg:col-span-1">
              {renderGroupMembersPanel()}
            </div>
          </motion.div>
        )
        }

        {/* Step 5: Application Form */}
        {
          step === 'application' && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className={applicationType === 'group'
                ? "grid grid-cols-1 lg:grid-cols-3 gap-8 max-w-6xl mx-auto"
                : "max-w-4xl mx-auto"
              }
            >
              <div className={applicationType === 'group' ? "lg:col-span-2" : ""}>
                <Card className="border-teal-200 dark:border-teal-800 shadow-xl overflow-hidden">
                <div className="bg-teal-600 p-6 text-white flex items-center justify-between sticky top-0 z-10">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-white/20 rounded-lg backdrop-blur-sm">
                      <Briefcase className="w-6 h-6 text-white" />
                    </div>
                    <div className="hidden sm:block">
                      <div className="flex items-center gap-2">
                        <h2 className="text-xl font-bold font-display">Application Form</h2>
                        {applicationType === 'group' && isGroupLeader && (
                          <Badge className="bg-white/20 hover:bg-white/30 text-white border-0 text-[10px] h-5 py-0">
                            Group Leader
                          </Badge>
                        )}
                      </div>
                      <p className="text-teal-100 text-sm">Select projects and submit</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    {applicationType === 'solo' && (
                      <Button
                        variant="outline"
                        onClick={() => {
                          setStep('choice');
                          setApplicationType(null);
                        }}
                        className="h-10 px-4 bg-white/10 border-white/20 text-white hover:bg-white/20 hover:text-white"
                      >
                        Back
                      </Button>
                    )}
                    {applicationType === 'group' && !isGroupLeader && (
                      <Button
                        variant="outline"
                        onClick={() => setStep('member-waiting')}
                        className="h-10 px-4 bg-white/10 border-white/20 text-white hover:bg-white/20 hover:text-white"
                      >
                        Back
                      </Button>
                    )}
                    {(applicationType === 'solo' || (applicationType === 'group' && isGroupLeader)) && (
                      <Button
                        onClick={handleProceedToVerification}
                        disabled={loading || selectedProjects.length === 0}
                        className={`
                        h-10 px-6 font-bold shadow-lg transition-all
                        ${selectedProjects.length > 0
                            ? 'bg-white text-teal-600 hover:bg-teal-50'
                            : 'bg-white/10 text-white/50 cursor-not-allowed border-white/10'}
                      `}
                      >
                        {loading ? <Loader2 className="animate-spin mr-2" /> : applicationType === 'group' ? 'Review & Submit' : 'Submit Now'}
                      </Button>
                    )}
                    <div className="flex items-center gap-3">
                      {applicationType !== 'solo' && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={async () => {
                            setIsRefreshing(true);
                            await fetchExistingGroup();
                            setTimeout(() => setIsRefreshing(false), 800);
                            toast.success('Application data refreshed');
                          }}
                          className="h-10 w-10 text-white hover:bg-white/10"
                          title="Sync Form"
                        >
                          <RefreshCw className={`w-5 h-5 ${isRefreshing ? 'animate-spin' : ''}`} />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={applicationType === 'solo' ? handleResetForm : handleDeleteGroup}
                        className="h-10 w-10 text-white hover:bg-white/10"
                        title={applicationType === 'solo' ? 'Clear Form' : 'Discard Application & Group'}
                      >
                        <Trash2 className="w-5 h-5" />
                      </Button>
                    </div>
                  </div>
                </div>

                <CardContent className="p-8 space-y-8">
                  {/* Access Warning for Non-Leaders */}
                  {applicationType === 'group' && !isGroupLeader && (
                    <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-4">
                      <div className="p-2 bg-red-100 rounded-full text-red-600">
                        <XCircle className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-red-900">Access Restricted</h3>
                        <p className="text-sm text-red-800 mt-1">
                          Only the group leader can fill out and submit the application form. Please wait for your leader to complete this step.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Main Form Content */}
                  {(applicationType === 'solo' || (applicationType === 'group' && isGroupLeader)) && (
                    <>
                      {applicationType === 'group' && (
                        <div className="flex flex-col md:flex-row gap-6">
                          <div className="flex-1 p-4 bg-teal-50 border border-teal-200 rounded-xl relative overflow-hidden group">
                            <div className="absolute top-0 right-0 p-2 opacity-5 group-hover:opacity-10 transition-opacity">
                              <Users className="w-16 h-16" />
                            </div>
                            <div className="flex items-start justify-between">
                              <div>
                                <h3 className="font-bold text-teal-900 mb-2 flex items-center gap-2">
                                  <Users className="w-4 h-4" /> Group Application
                                </h3>
                                <p className="text-sm text-teal-800">
                                  You are submitting on behalf of your group members.
                                </p>
                              </div>
                            </div>
                          </div>
                          {groupCode && (
                            <div className="flex-1 p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                              <div>
                                <p className="text-xs text-slate-500 uppercase tracking-wider mb-1">Group Code</p>
                                <p className="text-xl font-mono font-bold text-slate-900">{formatGroupCode(groupCode)}</p>
                              </div>
                              <div className="text-right flex flex-col items-end gap-1">
                                <p className="text-xs text-slate-500">Status</p>
                                <Badge variant="secondary" className="bg-teal-100 text-teal-700 hover:bg-teal-100 whitespace-nowrap">
                                  {groupMembers.length}/4 Joined
                                </Badge>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="space-y-6">
                        <div className="grid md:grid-cols-2 gap-6">
                          <div className="space-y-2">
                            <Label>Department</Label>
                            <Input
                              value={formData.department === 'Others' ? (deptOther || 'Others') : (formData.department || 'Not Onboarded')}
                              readOnly
                              disabled
                              className="h-11 rounded-lg bg-slate-100/80 border-slate-200 cursor-not-allowed"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Specialization</Label>
                            <Input
                              value={formData.specialization === 'Others' ? (specOther || 'Others') : (formData.specialization || 'Not Onboarded')}
                              readOnly
                              disabled
                              className="h-11 rounded-lg bg-slate-100/80 border-slate-200 cursor-not-allowed"
                            />
                          </div>

                          {(applicationType === 'solo' || (applicationType === 'group' && isGroupLeader)) && (
                            <div className="space-y-2 col-span-2">
                              <Label>CGPA <span className="text-red-500">*</span></Label>
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                max="10"
                                value={formData.cgpa || ''}
                                onChange={(e) => setFormData({ ...formData, cgpa: parseFloat(e.target.value) })}
                                placeholder="e.g. 9.5"
                                className="h-11"
                                required
                              />
                            </div>
                          )}
                        </div>

                        {/* Research Areas Section */}
                        <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                          <div>
                            <Label className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                              Research Areas <span className="text-red-500">*</span>
                              <span className="text-xs font-normal text-slate-500">
                                (Select between 1 and 5 areas)
                              </span>
                            </Label>
                            <p className="text-xs text-slate-500 mt-1">
                              Identify the technical domains your project covers.
                            </p>
                          </div>

                          <MultiSelect
                            selected={researchAreas}
                            onChange={setResearchAreas}
                            options={RESEARCH_AREAS_OPTIONS}
                            placeholder="Select research areas (1-5)..."
                            maxSelections={5}
                          />

                          {researchAreas.includes('Other') && (
                            <div className="space-y-2 mt-4 animate-in fade-in slide-in-from-top-1 duration-200">
                              <Label htmlFor="researchAreasOther" className="text-sm font-semibold">
                                Please specify "Other" Research Area <span className="text-red-500">*</span>
                              </Label>
                              <Input
                                id="researchAreasOther"
                                value={researchAreasOther}
                                onChange={(e) => setResearchAreasOther(e.target.value.slice(0, 80))}
                                placeholder="Specify custom research area (max 80 characters)"
                                maxLength={80}
                                className="h-11"
                                required
                              />
                              <div className="text-right text-xs text-slate-400">
                                {researchAreasOther.length}/80 characters
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                          <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-3">
                              <h3 className="text-lg font-bold flex items-center gap-2">
                                Select Projects <Badge variant={selectedProjects.length > 0 ? 'default' : 'secondary'} className={selectedProjects.length > 0 ? 'bg-teal-600' : ''}>{selectedProjects.length}/3</Badge>
                              </h3>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setIsProjectListExpanded(!isProjectListExpanded)}
                                className="text-teal-600 hover:text-teal-700 hover:bg-teal-50 h-8"
                              >
                                {isProjectListExpanded ? (
                                  <><Minimize2 className="w-4 h-4 mr-2" /> Compact View</>
                                ) : (
                                  <><Maximize2 className="w-4 h-4 mr-2" /> Expand View</>
                                )}
                              </Button>
                            </div>
                            <span className="text-sm text-slate-500 hidden sm:inline">Select up to 3 projects in order of preference</span>
                          </div>

                          <div
                            className={`grid gap-4 overflow-y-auto pr-2 custom-scrollbar transition-all duration-300 ${isProjectListExpanded ? 'max-h-[800px]' : 'max-h-[500px]'
                              }`}
                            data-lenis-prevent
                          >
                            {projects.length === 0 ? (
                              <div className="text-center py-12 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                                <p className="text-slate-500">No projects available for selection yet.</p>
                              </div>
                            ) : (
                              projects.map(project => {
                                const isSelected = selectedProjects.includes(project._id);
                                const selectionIndex = selectedProjects.indexOf(project._id) + 1;

                                return (
                                  <div
                                    key={project._id}
                                    onClick={() => handleProjectSelection(project._id)}
                                    className={`
                                        relative p-6 rounded-xl border-2 transition-all cursor-pointer group
                                        ${isSelected
                                        ? 'border-teal-500 bg-teal-50/50 dark:bg-teal-900/10 shadow-md'
                                        : 'border-slate-200 dark:border-slate-800 hover:border-teal-300 dark:hover:border-teal-700 hover:bg-white dark:hover:bg-slate-900'
                                      }
                                      `}
                                  >
                                    <div className="flex items-start gap-4">
                                      <div className={`
                                            w-6 h-6 rounded-full flex items-center justify-center border transition-colors flex-shrink-0 mt-1
                                            ${isSelected ? 'bg-teal-500 border-teal-500 text-white' : 'border-slate-300 bg-white dark:bg-slate-800 text-transparent group-hover:border-teal-400'}
                                          `}>
                                        {isSelected ? <CheckCircle className="w-4 h-4" /> : null}
                                      </div>
                                      <div className="flex-1">
                                        <div className="flex items-start justify-between gap-4">
                                          <div>
                                            <h4 className={`font-bold text-lg mb-1 ${isSelected ? 'text-teal-900 dark:text-teal-100' : 'text-slate-900 dark:text-slate-100'}`}>
                                              {project.title}
                                            </h4>
                                            <p className="text-slate-600 dark:text-slate-400 text-sm leading-relaxed mb-3">
                                              {project.brief}
                                            </p>

                                            {project.prerequisites && (
                                              <div className="mb-3 text-xs bg-amber-50 dark:bg-amber-900/10 border border-amber-100 dark:border-amber-800/30 p-2 rounded text-amber-900 dark:text-amber-100">
                                                <span className="font-bold">Prerequisites: </span>
                                                {project.prerequisites}
                                              </div>
                                            )}
                                          </div>
                                          {isSelected && (
                                            <Badge className="bg-teal-600 pointer-events-none whitespace-nowrap">
                                              Choice #{selectionIndex}
                                            </Badge>
                                          )}
                                        </div>

                                        <div className="flex items-center gap-3 text-xs text-slate-500">
                                          <span className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded">
                                            <User className="w-3 h-3" /> {project.facultyName}
                                          </span>
                                          <span className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded">
                                            <GraduationCap className="w-3 h-3" /> {project.department}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>

                        {selectedProjects.length === 0 && projects.length > 0 && (
                          <p className="text-center text-sm text-red-500 mt-3 animate-pulse">
                            Please select at least one project to proceed
                          </p>
                        )}
                      </div>
                    </>
                  )}

                  {applicationType === 'group' && !isGroupLeader && (
                    <div className="bg-slate-50 p-6 rounded-xl border border-slate-200 text-center">
                      <p className="text-slate-600 mb-4 font-medium italic">
                        "Wait for your group leader to finalize the project selection..."
                      </p>
                      <div className="flex justify-center gap-4">
                        <Button variant="destructive" onClick={handleLeaveGroup} disabled={loading}>
                          Leave Group
                        </Button>
                        <Button variant="outline" onClick={() => setStep('member-waiting')}>
                          Back to Status
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
            {applicationType === 'group' && (
              <div className="lg:col-span-1">
                {renderGroupMembersPanel()}
              </div>
            )}
          </motion.div>
        )
        }

        {/* Step 4: Verify Group Members (Group Applications Only) */}
        {
          step === 'verify-members' && applicationType === 'group' && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="max-w-3xl mx-auto"
            >
              <Card className="border-teal-200 dark:border-teal-800 shadow-xl overflow-hidden">
                <div className="bg-teal-600 p-6 text-white flex items-center justify-between sticky top-0 z-10">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-white/20 rounded-lg backdrop-blur-sm">
                      <ShieldCheck className="w-6 h-6 text-white" />
                    </div>
                    <div className="hidden sm:block">
                      <div className="flex items-center gap-2">
                        <h2 className="text-xl font-bold font-display">Final Verification</h2>
                        <Badge className="bg-white/20 hover:bg-white/30 text-white border-0 text-[10px] h-5 font-mono">
                          {formatGroupCode(groupCode)}
                        </Badge>
                      </div>
                      <p className="text-teal-100 text-sm">Review team and projects</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={async () => {
                        setIsRefreshing(true);
                        await fetchExistingGroup();
                        setTimeout(() => setIsRefreshing(false), 800);
                        toast.success('Team status updated');
                      }}
                      className="h-10 w-10 text-white hover:bg-white/10"
                      title="Refresh Team"
                    >
                      <RefreshCw className={`w-5 h-5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => setStep('application')}
                      disabled={loading}
                      className="h-10 px-4 bg-white/10 border-white/20 text-white hover:bg-white/20 hover:text-white"
                    >
                      Edit Form
                    </Button>
                    <Button
                      onClick={handleSubmitApplication}
                      className="h-10 px-6 bg-white text-teal-600 hover:bg-teal-50 font-bold shadow-lg transition-all"
                      disabled={loading || groupMembers.length < 2 || groupMembers.some(m => !memberDetails.some(d => (d.userId?._id || d.userId) === (m._id || m.id)))}
                    >
                      {loading ? <Loader2 className="animate-spin mr-2" /> : 'Confirm & Submit'}
                    </Button>
                  </div>
                </div>

                <CardContent className="p-8 space-y-8">
                  {/* Member Verification List */}
                  <div>
                    <h3 className="font-bold text-lg mb-4 flex items-center gap-2 text-slate-900 dark:text-slate-100">
                      <Users className="w-5 h-5 text-teal-600" /> Team Members <Badge>{groupMembers.length}</Badge>
                    </h3>

                    <div className="grid gap-3">
                      {groupMembers.map((member: any, index: number) => {
                        const memberDetail = memberDetails.find(detail => {
                          const detailUserId = detail.userId?._id || detail.userId;
                          const memberUserId = member._id || member.id;
                          const detailUserIdString = typeof detailUserId === 'string' ? detailUserId : (detailUserId as any)?.toString?.();
                          const memberUserIdString = typeof memberUserId === 'string' ? memberUserId : (memberUserId as any)?.toString?.();
                          return detailUserIdString === memberUserIdString;
                        });
                        const hasSubmittedDetailsAndCgpa = !!memberDetail && memberDetail.cgpa !== undefined && memberDetail.cgpa !== null;

                        return (
                          <div
                            key={member._id || index}
                            className={`p-4 border rounded-xl flex items-center justify-between transition-all group
                               ${hasSubmittedDetailsAndCgpa
                                ? 'border-teal-200 bg-teal-50/30 dark:bg-teal-900/10'
                                : 'border-amber-200 bg-amber-50/50 dark:bg-amber-900/10'}
                             `}
                          >
                            <div className="flex items-center gap-4">
                              <div className={`w-12 h-12 rounded-full flex items-center justify-center font-bold text-white shadow-sm ring-2 ring-white
                                 ${hasSubmittedDetailsAndCgpa ? 'bg-teal-600' : 'bg-amber-500'}
                               `}>
                                {member.name?.charAt(0).toUpperCase() || 'U'}
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <p className="font-bold text-slate-900 dark:text-slate-100">{member.name || 'Unknown'}</p>
                                  {member._id === user?.id && <Badge variant="secondary" className="bg-teal-100 text-teal-700 text-[10px] h-5">You</Badge>}
                                  {isGroupLeader && member._id === user?.id && <Badge className="bg-teal-600 text-white border-0 text-[10px] h-5">Leader</Badge>}
                                </div>
                                <p className="text-xs text-slate-500">{member.email}</p>

                                {memberDetail ? (
                                  <div className="flex items-center gap-2 mt-1.5">
                                    <Badge className="bg-teal-100 text-teal-700 hover:bg-teal-100 border-teal-200 text-[9px] h-4 py-0 flex gap-1 items-center">
                                      <CheckCircle className="w-2.5 h-2.5" /> Ready
                                    </Badge>
                                    <span className="text-[10px] text-slate-400">{memberDetail.department}</span>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2 mt-1.5 text-amber-600">
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span className="text-[10px] font-semibold">Details Pending</span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              {isGroupLeader && member._id !== user?.id && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleRemoveMember(member._id)}
                                  disabled={loading}
                                  className="text-red-500 hover:text-red-700 hover:bg-red-50"
                                >
                                  Remove
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {groupMembers.length < 2 && (
                    <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg flex gap-3">
                      <div className="p-2 bg-amber-100 rounded-full h-fit text-amber-600">
                        <Users className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="font-bold text-amber-900 text-sm">Minimum Members Required</h4>
                        <p className="text-sm text-amber-800 mt-1">
                          Your group needs at least 2 members to submit an application. Please invite more members using your group code.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Selected Projects Summary */}
                  <div>
                    <h3 className="font-bold text-lg mb-4 flex items-center gap-2 text-slate-900 dark:text-slate-100">
                      <LayoutGrid className="w-5 h-5 text-teal-600" /> Selected Projects
                    </h3>
                    <div className="space-y-3">
                      {selectedProjects.map((projectId, index) => {
                        const project = projects.find(p => p._id === projectId);
                        return project ? (
                          <div key={projectId} className="p-4 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center gap-4">
                            <div className="w-8 h-8 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center font-bold text-sm border border-teal-200">
                              {index + 1}
                            </div>
                            <div>
                              <p className="font-bold text-slate-900 dark:text-slate-100">{project.title}</p>
                              <p className="text-xs text-slate-500">{project.facultyName}</p>
                            </div>
                          </div>
                        ) : null;
                      })}
                    </div>
                  </div>

                  {/* Bottom info for clarity */}
                  <p className="text-center text-sm text-slate-500 italic">
                    Review the team and selected projects carefully before confirming.
                  </p>
                </CardContent>
              </Card>
            </motion.div>
          )
        }
        {/* Final Confirmation Modal */}
        <ConfirmationModal
          isOpen={confirmConfig.isOpen}
          onClose={() => setConfirmConfig({ ...confirmConfig, isOpen: false })}
          onConfirm={confirmConfig.action}
          title={confirmConfig.title}
          message={confirmConfig.message}
          type={confirmConfig.type}
          confirmText={confirmConfig.type === 'danger' ? 'Delete Permanently' : 'Confirm'}
        />
      </div >
    </div >
  );
}

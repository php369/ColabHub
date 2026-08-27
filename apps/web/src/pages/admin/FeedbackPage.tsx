import { useState } from 'react';
import {
  MessageSquare,
  Search,
  Filter,
  RefreshCw,
  Clock,
  User,
  Info,
  Globe,
  Monitor,
  Laptop,
  ChevronRight,
} from 'lucide-react';
import { apiClient } from '../../utils/api';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '../../components/ui/table';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { Textarea } from '../../components/ui/Textarea';
import { Button } from '../../components/ui/Button';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '../../components/ui/select';
import { Sheet, SheetContent, SheetTitle } from '../../components/ui/Sheet';
import { MobileFilterSheet } from '../../components/ui/MobileFilterSheet';
import { Label } from '../../components/ui/label';
import { PageHeader } from '../../components/layout/PageHeader';
import { AdminPageBody, PageEmptyRegion, PageRoot } from '../../components/layout/PageEmptyRegion';
import { FeedbackPageSkeleton } from './AdminPageSkeletons';
import { EmptyState } from '../../components/ui/EmptyState';
import { DashedEmptyRegion } from '../../components/ui/DashedEmptyRegion';
import { useInstituteScope } from '../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../hooks/useActiveInstitutes';

interface IFeedbackContext {
  url: string;
  browser: string;
  os: string;
  viewport: string;
  timestamp: string;
  userEmail: string;
  appVersion: string;
}

interface IFeedbackUser {
  _id: string;
  name: string;
  email: string;
  role: string;
  department?: string;
}

interface IFeedback {
  _id: string;
  feedbackId: string;
  title: string;
  description: string;
  type: 'Bug Report' | 'Feature Request' | 'UI/UX Feedback' | 'Performance Issue' | 'General Feedback';
  context: IFeedbackContext;
  user?: IFeedbackUser;
  instituteId?: string;
  status: 'New' | 'In Review' | 'Planned' | 'Fixed' | 'Closed' | 'Duplicate';
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export function FeedbackPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterAppVersion, setFilterAppVersion] = useState('all');
  const [filterInstitute, setFilterInstitute] = useState('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'unresolved'>('newest');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // G7: coordinators are auto-scoped to their own institute server-side
  // (GET /feedback) — this dropdown only matters for admin, who sees every
  // institute's feedback and filters client-side, same as Type/Status/Version.
  const { isAdminScope } = useInstituteScope();
  const { institutes } = useActiveInstitutes(isAdminScope);

  // Sheet Detail State
  const [selectedFeedback, setSelectedFeedback] = useState<IFeedback | null>(null);
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [adminNotesInput, setAdminNotesInput] = useState('');
  const [statusInput, setStatusInput] = useState<'New' | 'In Review' | 'Planned' | 'Fixed' | 'Closed' | 'Duplicate'>('New');

  const feedbackQuery = useApiQuery<IFeedback[]>(
    queryKeys.admin.feedback(),
    () => apiClient.get('/feedback'),
    { staleTime: staleTimes.standard }
  );
  const feedbacks = feedbackQuery.data ?? [];
  const loading = feedbackQuery.isLoading;
  const refreshing = feedbackQuery.isFetching && !loading;

  const handleRowClick = (feedback: IFeedback) => {
    setSelectedFeedback(feedback);
    setAdminNotesInput(feedback.adminNotes || '');
    setStatusInput(feedback.status);
    setIsPanelOpen(true);
  };

  const updateFeedbackMutation = useApiMutation<
    IFeedback,
    { id: string; feedbackId: string; status: typeof statusInput; adminNotes: string }
  >(
    ({ id, status, adminNotes }) => apiClient.patch(`/feedback/${id}`, { status, adminNotes }),
    {
      invalidates: [queryKeys.admin.feedback()],
      successMessage: (_data, vars) => `Feedback ${vars.feedbackId} updated successfully`,
    }
  );
  const updating = updateFeedbackMutation.isPending;

  const handleSaveChanges = async () => {
    if (!selectedFeedback) return;
    try {
      const data = await updateFeedbackMutation.mutateAsync({
        id: selectedFeedback._id,
        feedbackId: selectedFeedback.feedbackId,
        status: statusInput,
        adminNotes: adminNotesInput,
      });
      setSelectedFeedback({ ...selectedFeedback, ...data });
    } catch {
      // useApiMutation already surfaced the error toast.
    }
  };

  // Get distinct app versions for filters
  const appVersions = Array.from(
    new Set(feedbacks.map(f => f.context?.appVersion).filter(Boolean))
  );

  // Status badging mapping
  const getStatusBadgeVariant = (status: IFeedback['status']) => {
    switch (status) {
      case 'New': return 'info';
      case 'In Review': return 'warning';
      case 'Planned': return 'default';
      case 'Fixed': return 'success';
      case 'Closed': return 'secondary';
      case 'Duplicate': return 'error';
      default: return 'outline';
    }
  };

  // Filter & Search Logic
  const filteredFeedbacks = feedbacks
    .filter(f => {
      // Search
      const search = searchQuery.toLowerCase();
      const matchesSearch = 
        f.feedbackId?.toLowerCase().includes(search) ||
        f.title?.toLowerCase().includes(search) ||
        f.description?.toLowerCase().includes(search) ||
        f.context?.userEmail?.toLowerCase().includes(search) ||
        f.user?.email?.toLowerCase().includes(search);

      // Filters
      const matchesType = filterType === 'all' || f.type === filterType;
      const matchesStatus = filterStatus === 'all' || f.status === filterStatus;
      const matchesVersion = filterAppVersion === 'all' || f.context?.appVersion === filterAppVersion;
      const matchesInstitute = filterInstitute === 'all' || f.instituteId === filterInstitute;

      return matchesSearch && matchesType && matchesStatus && matchesVersion && matchesInstitute;
    })
    .sort((a, b) => {
      if (sortBy === 'newest') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sortBy === 'oldest') {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      if (sortBy === 'unresolved') {
        const isUnresolved = (s: string) => s === 'New' || s === 'In Review';
        if (isUnresolved(a.status) && !isUnresolved(b.status)) return -1;
        if (!isUnresolved(a.status) && isUnresolved(b.status)) return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      return 0;
    });

  // Count of non-default filters, shown as a badge on the mobile filter-icon
  // button — same convention as Master Control's UserManagementModule.
  const activeFilterCount = [
    filterType !== 'all',
    filterStatus !== 'all',
    filterAppVersion !== 'all',
    filterInstitute !== 'all',
    sortBy !== 'newest',
  ].filter(Boolean).length;

  if (loading) {
    return <FeedbackPageSkeleton />;
  }

  return (
    <PageRoot>
      <PageHeader
        title="Feedback"
        icon={<MessageSquare className="w-6 h-6" />}
        iconVariant="bare"
        // Icon-only on mobile via `mobileAction` (inline with the title row,
        // instead of `actions`' default stack-below behavior, which is what
        // was wrapping it to its own line); full labeled button stays in
        // `actions` for `md:`+, where PageHeader already places actions
        // beside the title on one row.
        mobileAction={
          <Button
            onClick={() => feedbackQuery.refetch()}
            disabled={refreshing}
            variant="outline"
            size="icon"
            aria-label="Refresh list"
            className="rounded-xl border-border hover:bg-surfaceAlt"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </Button>
        }
        actions={
          <Button
            onClick={() => feedbackQuery.refetch()}
            disabled={refreshing}
            variant="outline"
            className="hidden md:flex items-center gap-2 rounded-xl border-border hover:bg-surfaceAlt"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : 'Refresh List'}
          </Button>
        }
      />

      <AdminPageBody fill className="space-y-8">
      {/* Search & Filters — same pattern as Master Control's module toolbars
          (UserManagementModule.tsx etc.): search stays inline and compact at
          every width; the individual filter dropdowns are visible inline
          only at xl+ (there's room for all four), and collapse into a single
          Filter icon button below xl that opens the two-pane MobileFilterSheet
          drawer instead of stacking every dropdown as its own full-width row. */}
      <div className="rounded-lg border border-border bg-surface p-4 md:p-5">
        {/* Always a single row, even on the narrowest phones — search
            shrinks (flex-1 min-w-0) rather than dropping to its own line
            above the filter icon, which was the reported bug (two lines on
            mobile instead of one, unlike Master Control's toolbar). */}
        <div className="flex flex-row items-center gap-3">
          <div className="relative group flex-1 min-w-0">
            <div className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none">
              <Search className="h-4 w-4 text-textSecondary group-focus-within:text-primary transition-colors" />
            </div>
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by ID, title, email, description..."
              className="pl-10 h-10 border-border focus:border-primary rounded-xl text-sm"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="hidden xl:flex w-[160px] h-10 border-border rounded-xl bg-surface text-text">
                <SelectValue placeholder="All Types" />
              </SelectTrigger>
              <SelectContent className="z-[200]">
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="Bug Report">Bug Report</SelectItem>
                <SelectItem value="Feature Request">Feature Request</SelectItem>
                <SelectItem value="UI/UX Feedback">UI/UX Feedback</SelectItem>
                <SelectItem value="Performance Issue">Performance Issue</SelectItem>
                <SelectItem value="General Feedback">General Feedback</SelectItem>
              </SelectContent>
            </Select>

            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="hidden xl:flex w-[150px] h-10 border-border rounded-xl bg-surface text-text">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent className="z-[200]">
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="New">New</SelectItem>
                <SelectItem value="In Review">In Review</SelectItem>
                <SelectItem value="Planned">Planned</SelectItem>
                <SelectItem value="Fixed">Fixed</SelectItem>
                <SelectItem value="Closed">Closed</SelectItem>
                <SelectItem value="Duplicate">Duplicate</SelectItem>
              </SelectContent>
            </Select>

            <Select value={filterAppVersion} onValueChange={setFilterAppVersion}>
              <SelectTrigger className="hidden xl:flex w-[140px] h-10 border-border rounded-xl bg-surface text-text">
                <SelectValue placeholder="All Versions" />
              </SelectTrigger>
              <SelectContent className="z-[200]">
                <SelectItem value="all">All Versions</SelectItem>
                {appVersions.map(v => (
                  <SelectItem key={v} value={v}>{v}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={sortBy} onValueChange={(val: any) => setSortBy(val)}>
              <SelectTrigger className="hidden xl:flex w-[160px] h-10 border-border rounded-xl bg-surface text-text">
                <SelectValue placeholder="Newest first" />
              </SelectTrigger>
              <SelectContent className="z-[200]">
                <SelectItem value="newest">Newest first</SelectItem>
                <SelectItem value="oldest">Oldest first</SelectItem>
                <SelectItem value="unresolved">Unresolved first</SelectItem>
              </SelectContent>
            </Select>

            {isAdminScope && (
              <Select value={filterInstitute} onValueChange={setFilterInstitute}>
                <SelectTrigger className="hidden xl:flex w-[160px] h-10 border-border rounded-xl bg-surface text-text">
                  <SelectValue placeholder="All Institutes" />
                </SelectTrigger>
                <SelectContent className="z-[200]">
                  <SelectItem value="all">All Institutes</SelectItem>
                  {institutes.map(i => (
                    <SelectItem key={i._id} value={i._id}>{i.shortName || i.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Button
              variant="outline"
              className="xl:hidden h-10 px-3 relative"
              onClick={() => setMobileFiltersOpen(true)}
              aria-label="Open filters"
            >
              <Filter className="w-4 h-4" />
              {activeFilterCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
                  {activeFilterCount}
                </span>
              )}
            </Button>
          </div>
        </div>
      </div>

      <MobileFilterSheet
        open={mobileFiltersOpen}
        onOpenChange={setMobileFiltersOpen}
        title="Filter Feedback"
        onApply={() => setMobileFiltersOpen(false)}
        onClear={() => {
          setFilterType('all');
          setFilterStatus('all');
          setFilterAppVersion('all');
          setFilterInstitute('all');
          setSortBy('newest');
        }}
        categories={[
          {
            id: 'type', label: 'Type', type: 'radio', value: filterType, onChange: setFilterType,
            options: [
              { value: 'all', label: 'All Types' },
              { value: 'Bug Report', label: 'Bug Report' },
              { value: 'Feature Request', label: 'Feature Request' },
              { value: 'UI/UX Feedback', label: 'UI/UX Feedback' },
              { value: 'Performance Issue', label: 'Performance Issue' },
              { value: 'General Feedback', label: 'General Feedback' },
            ],
          },
          {
            id: 'status', label: 'Status', type: 'radio', value: filterStatus, onChange: setFilterStatus,
            options: [
              { value: 'all', label: 'All Statuses' },
              { value: 'New', label: 'New' },
              { value: 'In Review', label: 'In Review' },
              { value: 'Planned', label: 'Planned' },
              { value: 'Fixed', label: 'Fixed' },
              { value: 'Closed', label: 'Closed' },
              { value: 'Duplicate', label: 'Duplicate' },
            ],
          },
          {
            id: 'version', label: 'App Version', type: 'radio', value: filterAppVersion, onChange: setFilterAppVersion,
            options: [{ value: 'all', label: 'All Versions' }, ...appVersions.map(v => ({ value: v, label: v }))],
          },
          {
            id: 'sort', label: 'Sort By', type: 'radio', value: sortBy, onChange: (v: string) => setSortBy(v as typeof sortBy),
            options: [
              { value: 'newest', label: 'Newest first' },
              { value: 'oldest', label: 'Oldest first' },
              { value: 'unresolved', label: 'Unresolved first' },
            ],
          },
          ...(isAdminScope ? [{
            id: 'institute', label: 'Institute', type: 'radio' as const, value: filterInstitute, onChange: setFilterInstitute,
            options: [{ value: 'all', label: 'All Institutes' }, ...institutes.map(i => ({ value: i._id, label: i.shortName || i.name }))],
          }] : []),
        ]}
      />

      {/* Feedback Table (desktop) / Card list (mobile) — same table-to-card
          transform Master Control uses (D9 category 6), not a horizontal-
          scroll fallback: this is a primary record list, not a dense
          settings matrix, so cards read better than a squeezed/scrolled table. */}
      {feedbackQuery.isError ? (
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          <EmptyState
            variant="error"
            title="Couldn't load feedback"
            description="Something went wrong while fetching feedback submissions."
            action={<Button onClick={() => feedbackQuery.refetch()}>Retry</Button>}
          />
        </PageEmptyRegion>
      ) : filteredFeedbacks.length > 0 ? (
        <>
          <div className="hidden overflow-hidden rounded-lg border border-border bg-surface md:block">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-surfaceAlt/75 border-b border-border">
                  <TableRow>
                    <TableHead className="font-bold text-textSecondary py-4 px-6 w-36">Feedback ID</TableHead>
                    <TableHead className="font-bold text-textSecondary py-4 px-6 w-36">Type</TableHead>
                    <TableHead className="font-bold text-textSecondary py-4 px-6">Title</TableHead>
                    <TableHead className="font-bold text-textSecondary py-4 px-6 w-56">User</TableHead>
                    <TableHead className="font-bold text-textSecondary py-4 px-6 w-40">Date</TableHead>
                    <TableHead className="font-bold text-textSecondary py-4 px-6 w-32">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredFeedbacks.map((item) => (
                    <TableRow
                      key={item._id}
                      onClick={() => handleRowClick(item)}
                      className="hover:bg-surfaceAlt/50 cursor-pointer transition-colors border-b border-border"
                    >
                      <TableCell className="py-4 px-6 font-mono font-bold text-text text-xs">
                        {item.feedbackId || 'Unknown'}
                      </TableCell>
                      <TableCell className="py-4 px-6">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold
                          ${item.type === 'Bug Report' ? 'bg-error/10 text-error border border-error/20' :
                            item.type === 'Feature Request' ? 'bg-chart-4/10 text-chart-4 border border-chart-4/20' :
                            item.type === 'UI/UX Feedback' ? 'bg-info/10 text-info border border-info/20' :
                            item.type === 'Performance Issue' ? 'bg-warning/10 text-warning border border-warning/20' :
                            'bg-surfaceAlt text-textSecondary border border-border'
                          }`}
                        >
                          {item.type}
                        </span>
                      </TableCell>
                      <TableCell className="py-4 px-6 font-semibold text-text line-clamp-1 max-w-sm">
                        {item.title}
                      </TableCell>
                      <TableCell className="py-4 px-6">
                        <div className="flex flex-col">
                          <span className="font-semibold text-text text-xs truncate max-w-[200px]">
                            {item.user?.name || 'Anonymous Student'}
                          </span>
                          <span className="text-textSecondary text-[10px] truncate max-w-[200px]">
                            {item.context?.userEmail || item.user?.email || 'N/A'}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="py-4 px-6 text-textSecondary text-xs">
                        {new Date(item.createdAt).toLocaleDateString(undefined, {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </TableCell>
                      <TableCell className="py-4 px-6">
                        <Badge variant={getStatusBadgeVariant(item.status)} size="sm" className="font-bold">
                          {item.status}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          <div className="md:hidden space-y-3">
            {filteredFeedbacks.map((item) => (
              <button
                key={item._id}
                onClick={() => handleRowClick(item)}
                className="w-full text-left bg-surface border border-border rounded-xl p-4 flex items-center justify-between gap-3 hover:border-primary/40 hover:shadow-sm transition-all"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-text text-xs shrink-0">
                      {item.feedbackId || 'Unknown'}
                    </span>
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold shrink-0
                      ${item.type === 'Bug Report' ? 'bg-error/10 text-error border border-error/20' :
                        item.type === 'Feature Request' ? 'bg-chart-4/10 text-chart-4 border border-chart-4/20' :
                        item.type === 'UI/UX Feedback' ? 'bg-info/10 text-info border border-info/20' :
                        item.type === 'Performance Issue' ? 'bg-warning/10 text-warning border border-warning/20' :
                        'bg-surfaceAlt text-textSecondary border border-border'
                      }`}
                    >
                      {item.type}
                    </span>
                  </div>
                  <p className="font-semibold text-text text-sm line-clamp-1">{item.title}</p>
                  <p className="text-xs text-textSecondary truncate">
                    {item.user?.name || 'Anonymous Student'} · {new Date(item.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  </p>
                  <Badge variant={getStatusBadgeVariant(item.status)} size="sm" className="font-bold">
                    {item.status}
                  </Badge>
                </div>
                <ChevronRight className="w-5 h-5 text-textSecondary shrink-0" />
              </button>
            ))}
          </div>
        </>
      ) : feedbacks.length === 0 ? (
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          <DashedEmptyRegion title="No feedback yet" description="Submissions from the in-app feedback button appear here." />
        </PageEmptyRegion>
      ) : (
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          <DashedEmptyRegion
            variant="filtered-out"
            title="No matching submissions"
            description="Try clearing filters or search."
          />
        </PageEmptyRegion>
      )}
      </AdminPageBody>

      {/* Slide-out Detail View Panel */}
      <Sheet open={isPanelOpen} onOpenChange={setIsPanelOpen}>
        <SheetContent className="sm:max-w-xl w-full p-0 flex flex-col h-full bg-surface z-[200]">
          {selectedFeedback && (
            <>
              {/* Header */}
              <div className="p-6 border-b border-border flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-mono text-xs font-black px-2 py-0.5 bg-surfaceAlt rounded text-text">
                      {selectedFeedback.feedbackId}
                    </span>
                    <span className="text-xs text-textSecondary font-medium">
                      Submitted on {new Date(selectedFeedback.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <SheetTitle className="text-xl font-bold text-text line-clamp-1">
                    {selectedFeedback.title}
                  </SheetTitle>
                </div>
              </div>

              {/* Scrollable details content */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {/* User details */}
                <div className="bg-surfaceAlt p-4 rounded-xl border border-border flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center">
                      <User className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <h4 className="font-bold text-text text-sm">
                        {selectedFeedback.user?.name || 'Anonymous Student'}
                      </h4>
                      <p className="text-textSecondary text-xs">
                        {selectedFeedback.context?.userEmail || selectedFeedback.user?.email || 'N/A'}
                      </p>
                    </div>
                  </div>
                  {selectedFeedback.user?.role && (
                    <span className="text-xs px-2 py-0.5 bg-primary/10 text-primary font-bold rounded-full capitalize">
                      {selectedFeedback.user.role}
                    </span>
                  )}
                </div>

                {/* Description - PRESERVES FORMATTING */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-textSecondary uppercase tracking-wider">Feedback Details</h4>
                  <div className="border border-border rounded-xl p-4 bg-surfaceAlt max-h-60 overflow-y-auto">
                    <pre className="whitespace-pre-wrap font-sans text-sm text-text break-words leading-relaxed select-text">
                      {selectedFeedback.description}
                    </pre>
                  </div>
                </div>

                {/* Application Context Details */}
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-textSecondary uppercase tracking-wider">System & Environment Context</h4>
                  <div className="grid grid-cols-2 gap-3">
                    {/* Viewport */}
                    <div className="p-3 border border-border bg-surfaceAlt/50 rounded-xl flex items-center gap-2">
                      <Monitor className="w-4 h-4 text-textSecondary" />
                      <div>
                        <p className="text-[10px] text-textSecondary font-medium">Viewport</p>
                        <p className="text-xs font-bold text-text">{selectedFeedback.context?.viewport || 'Unknown'}</p>
                      </div>
                    </div>
                    {/* OS */}
                    <div className="p-3 border border-border bg-surfaceAlt/50 rounded-xl flex items-center gap-2">
                      <Laptop className="w-4 h-4 text-textSecondary" />
                      <div>
                        <p className="text-[10px] text-textSecondary font-medium">Operating System</p>
                        <p className="text-xs font-bold text-text">{selectedFeedback.context?.os || 'Unknown'}</p>
                      </div>
                    </div>
                    {/* Browser */}
                    <div className="p-3 border border-border bg-surfaceAlt/50 rounded-xl flex items-center gap-2">
                      <Globe className="w-4 h-4 text-textSecondary" />
                      <div>
                        <p className="text-[10px] text-textSecondary font-medium">Browser</p>
                        <p className="text-xs font-bold text-text truncate max-w-[150px]">{selectedFeedback.context?.browser || 'Unknown'}</p>
                      </div>
                    </div>
                    {/* App Version */}
                    <div className="p-3 border border-border bg-surfaceAlt/50 rounded-xl flex items-center gap-2">
                      <Info className="w-4 h-4 text-textSecondary" />
                      <div>
                        <p className="text-[10px] text-textSecondary font-medium">App Version</p>
                        <p className="text-xs font-bold text-text">{selectedFeedback.context?.appVersion || 'Unknown'}</p>
                      </div>
                    </div>
                  </div>

                  <div className="p-3 border border-border bg-surfaceAlt/50 rounded-xl space-y-1">
                    <p className="text-[10px] text-textSecondary font-medium">Source URL</p>
                    <p className="text-xs font-mono font-bold text-textSecondary break-all select-all">{selectedFeedback.context?.url || 'N/A'}</p>
                  </div>
                </div>

                <div className="border-t border-border my-6" />

                {/* Actions / Admin Section */}
                <div className="space-y-4">
                  <h4 className="text-xs font-bold text-textSecondary uppercase tracking-wider">Admin Status & Notes</h4>

                  {/* Status Picker */}
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-textSecondary">Status</Label>
                    <Select value={statusInput} onValueChange={(val: any) => setStatusInput(val)}>
                      <SelectTrigger className="h-10 border-border rounded-xl bg-surface text-text">
                        <SelectValue placeholder="Select Status" />
                      </SelectTrigger>
                      <SelectContent className="z-[250]">
                        <SelectItem value="New">New</SelectItem>
                        <SelectItem value="In Review">In Review</SelectItem>
                        <SelectItem value="Planned">Planned</SelectItem>
                        <SelectItem value="Fixed">Fixed</SelectItem>
                        <SelectItem value="Closed">Closed</SelectItem>
                        <SelectItem value="Duplicate">Duplicate</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Notes Textarea - PRESERVES FORMATTING */}
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <Label className="text-xs font-bold text-textSecondary">Internal Admin Notes</Label>
                      <span className="text-[10px] text-textSecondary italic">Not visible to regular users</span>
                    </div>
                    <Textarea
                      value={adminNotesInput}
                      onChange={(e) => setAdminNotesInput(e.target.value)}
                      placeholder="Add system triage details, task links, duplicate tickets reference, etc. Spacing and line breaks will be preserved."
                      rows={5}
                      className="border-border focus:border-primary rounded-xl text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Action Footer */}
              <div className="p-6 border-t border-border bg-surfaceAlt flex items-center justify-end gap-3">
                <Button
                  onClick={() => setIsPanelOpen(false)}
                  variant="outline"
                  className="rounded-xl border-border text-text bg-surface"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleSaveChanges}
                  disabled={updating}
                  className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl px-5 flex items-center gap-2"
                >
                  {updating ? (
                    <>
                      <Clock className="w-4 h-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    'Save Changes'
                  )}
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </PageRoot>
  );
}

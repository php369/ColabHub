import { useState, useEffect } from 'react';
import {
  MessageSquare,
  Search,
  RefreshCw,
  Clock,
  User,
  Info,
  Globe,
  Monitor,
  Laptop,
  AlertCircle
} from 'lucide-react';
import { apiClient } from '../../utils/api';
import { toast } from 'sonner';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '../../components/ui/table';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { Textarea } from '../../components/ui/Textarea';
import { Button } from '../../components/ui/Button';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '../../components/ui/select';
import { Sheet, SheetContent, SheetTitle } from '../../components/ui/Sheet';
import { GlassCard } from '../../components/ui/GlassCard';
import { Label } from '../../components/ui/label';
import { DashboardPageSkeleton } from '../../components/common/DashboardSkeletons';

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
  status: 'New' | 'In Review' | 'Planned' | 'Fixed' | 'Closed' | 'Duplicate';
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export function FeedbackPage() {
  const [feedbacks, setFeedbacks] = useState<IFeedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterAppVersion, setFilterAppVersion] = useState('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'unresolved'>('newest');
  
  // Sheet Detail State
  const [selectedFeedback, setSelectedFeedback] = useState<IFeedback | null>(null);
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [adminNotesInput, setAdminNotesInput] = useState('');
  const [statusInput, setStatusInput] = useState<'New' | 'In Review' | 'Planned' | 'Fixed' | 'Closed' | 'Duplicate'>('New');
  const [updating, setUpdating] = useState(false);

  const fetchFeedbacks = async (isSilent = false) => {
    if (isSilent) setRefreshing(true);
    else setLoading(true);
    
    try {
      const response = await apiClient.get<IFeedback[]>('/feedback');
      if (response.success && response.data) {
        setFeedbacks(response.data);
      } else {
        toast.error('Failed to load feedback data');
      }
    } catch (error) {
      console.error('Error fetching feedbacks:', error);
      toast.error('Failed to load feedback submissions');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchFeedbacks();
  }, []);

  const handleRowClick = (feedback: IFeedback) => {
    setSelectedFeedback(feedback);
    setAdminNotesInput(feedback.adminNotes || '');
    setStatusInput(feedback.status);
    setIsPanelOpen(true);
  };

  const handleSaveChanges = async () => {
    if (!selectedFeedback) return;
    
    setUpdating(true);
    try {
      const response = await apiClient.patch<IFeedback>(`/feedback/${selectedFeedback._id}`, {
        status: statusInput,
        adminNotes: adminNotesInput,
      });

      if (response.success && response.data) {
        toast.success(`Feedback ${selectedFeedback.feedbackId} updated successfully`);
        // Update local list
        setFeedbacks(prev => 
          prev.map(f => f._id === selectedFeedback._id ? { ...f, ...response.data } : f)
        );
        setSelectedFeedback({ ...selectedFeedback, ...response.data });
      } else {
        toast.error('Failed to update feedback details');
      }
    } catch (error) {
      console.error('Error updating feedback:', error);
      toast.error('Server error updating feedback status/notes');
    } finally {
      setUpdating(false);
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

      return matchesSearch && matchesType && matchesStatus && matchesVersion;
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

  if (loading) {
    return <DashboardPageSkeleton />;
  }

  return (
    <div className="min-h-screen p-6 space-y-8 max-w-[1600px] mx-auto pb-20">
      {/* Header Section */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-[#8B5CF6] rounded-2xl shadow-lg shadow-[#8B5CF6]/20">
              <MessageSquare className="w-8 h-8 text-white" />
            </div>
            <div>
              <h1 className="text-4xl font-black text-slate-900 tracking-tight font-heading">
                Feedback Dashboard
              </h1>
              <p className="text-slate-500 font-medium">Review, track, and respond to user feedback submissions</p>
            </div>
          </div>
        </div>

        <Button
          onClick={() => fetchFeedbacks(true)}
          disabled={refreshing}
          variant="outline"
          className="flex items-center gap-2 rounded-xl border-slate-300 hover:bg-slate-50"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing...' : 'Refresh List'}
        </Button>
      </header>

      {/* Search & Filters Controls */}
      <GlassCard hoverEffect={false} className="p-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          {/* Search bar */}
          <div className="md:col-span-4 space-y-2">
            <Label className="text-xs font-bold text-slate-500 uppercase">Search feedback</Label>
            <div className="relative group w-full">
              <div className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none">
                <Search className="h-4 w-4 text-slate-400 group-focus-within:text-[#8B5CF6] transition-colors" />
              </div>
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by ID, title, email, description..."
                className="pl-10 h-10 border-slate-300 focus:border-[#8B5CF6] rounded-xl text-sm"
              />
            </div>
          </div>

          {/* Type Filter */}
          <div className="md:col-span-2 space-y-2">
            <Label className="text-xs font-bold text-slate-500 uppercase">Type</Label>
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="h-10 border-slate-300 rounded-xl bg-white text-slate-700">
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
          </div>

          {/* Status Filter */}
          <div className="md:col-span-2 space-y-2">
            <Label className="text-xs font-bold text-slate-500 uppercase">Status</Label>
            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="h-10 border-slate-300 rounded-xl bg-white text-slate-700">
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
          </div>

          {/* App Version Filter */}
          <div className="md:col-span-2 space-y-2">
            <Label className="text-xs font-bold text-slate-500 uppercase">App Version</Label>
            <Select value={filterAppVersion} onValueChange={setFilterAppVersion}>
              <SelectTrigger className="h-10 border-slate-300 rounded-xl bg-white text-slate-700">
                <SelectValue placeholder="All Versions" />
              </SelectTrigger>
              <SelectContent className="z-[200]">
                <SelectItem value="all">All Versions</SelectItem>
                {appVersions.map(v => (
                  <SelectItem key={v} value={v}>{v}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Sort Control */}
          <div className="md:col-span-2 space-y-2">
            <Label className="text-xs font-bold text-slate-500 uppercase">Sort By</Label>
            <Select value={sortBy} onValueChange={(val: any) => setSortBy(val)}>
              <SelectTrigger className="h-10 border-slate-300 rounded-xl bg-white text-slate-700">
                <SelectValue placeholder="Newest first" />
              </SelectTrigger>
              <SelectContent className="z-[200]">
                <SelectItem value="newest">Newest first</SelectItem>
                <SelectItem value="oldest">Oldest first</SelectItem>
                <SelectItem value="unresolved">Unresolved first</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </GlassCard>

      {/* Feedback Table / List View */}
      <GlassCard hoverEffect={false} className="p-0 overflow-hidden border border-slate-200">
        {filteredFeedbacks.length > 0 ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50/75 border-b border-slate-200">
                <TableRow>
                  <TableHead className="font-bold text-slate-700 py-4 px-6 w-36">Feedback ID</TableHead>
                  <TableHead className="font-bold text-slate-700 py-4 px-6 w-36">Type</TableHead>
                  <TableHead className="font-bold text-slate-700 py-4 px-6">Title</TableHead>
                  <TableHead className="font-bold text-slate-700 py-4 px-6 w-56">User</TableHead>
                  <TableHead className="font-bold text-slate-700 py-4 px-6 w-40">Date</TableHead>
                  <TableHead className="font-bold text-slate-700 py-4 px-6 w-32">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredFeedbacks.map((item) => (
                  <TableRow
                    key={item._id}
                    onClick={() => handleRowClick(item)}
                    className="hover:bg-slate-50/50 cursor-pointer transition-colors border-b border-slate-100"
                  >
                    <TableCell className="py-4 px-6 font-mono font-bold text-slate-900 text-xs">
                      {item.feedbackId || 'Unknown'}
                    </TableCell>
                    <TableCell className="py-4 px-6">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold
                        ${item.type === 'Bug Report' ? 'bg-red-50 text-red-700 border border-red-100' :
                          item.type === 'Feature Request' ? 'bg-purple-50 text-purple-700 border border-purple-100' :
                          item.type === 'UI/UX Feedback' ? 'bg-blue-50 text-blue-700 border border-blue-100' :
                          item.type === 'Performance Issue' ? 'bg-amber-50 text-amber-700 border border-amber-100' :
                          'bg-slate-50 text-slate-700 border border-slate-100'
                        }`}
                      >
                        {item.type}
                      </span>
                    </TableCell>
                    <TableCell className="py-4 px-6 font-semibold text-slate-800 line-clamp-1 max-w-sm">
                      {item.title}
                    </TableCell>
                    <TableCell className="py-4 px-6">
                      <div className="flex flex-col">
                        <span className="font-semibold text-slate-700 text-xs truncate max-w-[200px]">
                          {item.user?.name || 'Anonymous Student'}
                        </span>
                        <span className="text-slate-400 text-[10px] truncate max-w-[200px]">
                          {item.context?.userEmail || item.user?.email || 'N/A'}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="py-4 px-6 text-slate-500 text-xs">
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
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400 space-y-4 bg-slate-50/50">
            <AlertCircle className="w-12 h-12 text-slate-300" />
            <div className="text-center">
              <h3 className="text-lg font-bold text-slate-600">No Feedback Found</h3>
              <p className="text-sm mt-1 max-w-xs text-slate-400">
                No submissions match your query. Try clearing your filters or search query.
              </p>
            </div>
          </div>
        )}
      </GlassCard>

      {/* Slide-out Detail View Panel */}
      <Sheet open={isPanelOpen} onOpenChange={setIsPanelOpen}>
        <SheetContent className="sm:max-w-xl w-full p-0 flex flex-col h-full bg-white z-[200]">
          {selectedFeedback && (
            <>
              {/* Header */}
              <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-mono text-xs font-black px-2 py-0.5 bg-slate-100 rounded text-slate-700">
                      {selectedFeedback.feedbackId}
                    </span>
                    <span className="text-xs text-slate-400 font-medium">
                      Submitted on {new Date(selectedFeedback.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <SheetTitle className="text-xl font-bold text-slate-800 line-clamp-1">
                    {selectedFeedback.title}
                  </SheetTitle>
                </div>
              </div>

              {/* Scrollable details content */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {/* User details */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-[#8B5CF6]/10 rounded-full flex items-center justify-center">
                      <User className="w-5 h-5 text-[#8B5CF6]" />
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-800 text-sm">
                        {selectedFeedback.user?.name || 'Anonymous Student'}
                      </h4>
                      <p className="text-slate-400 text-xs">
                        {selectedFeedback.context?.userEmail || selectedFeedback.user?.email || 'N/A'}
                      </p>
                    </div>
                  </div>
                  {selectedFeedback.user?.role && (
                    <span className="text-xs px-2 py-0.5 bg-[#8B5CF6]/10 text-[#8B5CF6] font-bold rounded-full capitalize">
                      {selectedFeedback.user.role}
                    </span>
                  )}
                </div>

                {/* Description - PRESERVES FORMATTING */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Feedback Details</h4>
                  <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 max-h-60 overflow-y-auto">
                    <pre className="whitespace-pre-wrap font-sans text-sm text-slate-700 break-words leading-relaxed select-text">
                      {selectedFeedback.description}
                    </pre>
                  </div>
                </div>

                {/* Application Context Details */}
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">System & Environment Context</h4>
                  <div className="grid grid-cols-2 gap-3">
                    {/* Viewport */}
                    <div className="p-3 border border-slate-100 bg-slate-50/50 rounded-xl flex items-center gap-2">
                      <Monitor className="w-4 h-4 text-slate-400" />
                      <div>
                        <p className="text-[10px] text-slate-400 font-medium">Viewport</p>
                        <p className="text-xs font-bold text-slate-700">{selectedFeedback.context?.viewport || 'Unknown'}</p>
                      </div>
                    </div>
                    {/* OS */}
                    <div className="p-3 border border-slate-100 bg-slate-50/50 rounded-xl flex items-center gap-2">
                      <Laptop className="w-4 h-4 text-slate-400" />
                      <div>
                        <p className="text-[10px] text-slate-400 font-medium">Operating System</p>
                        <p className="text-xs font-bold text-slate-700">{selectedFeedback.context?.os || 'Unknown'}</p>
                      </div>
                    </div>
                    {/* Browser */}
                    <div className="p-3 border border-slate-100 bg-slate-50/50 rounded-xl flex items-center gap-2">
                      <Globe className="w-4 h-4 text-slate-400" />
                      <div>
                        <p className="text-[10px] text-slate-400 font-medium">Browser</p>
                        <p className="text-xs font-bold text-slate-700 truncate max-w-[150px]">{selectedFeedback.context?.browser || 'Unknown'}</p>
                      </div>
                    </div>
                    {/* App Version */}
                    <div className="p-3 border border-slate-100 bg-slate-50/50 rounded-xl flex items-center gap-2">
                      <Info className="w-4 h-4 text-slate-400" />
                      <div>
                        <p className="text-[10px] text-slate-400 font-medium">App Version</p>
                        <p className="text-xs font-bold text-slate-700">{selectedFeedback.context?.appVersion || 'Unknown'}</p>
                      </div>
                    </div>
                  </div>

                  <div className="p-3 border border-slate-100 bg-slate-50/50 rounded-xl space-y-1">
                    <p className="text-[10px] text-slate-400 font-medium">Source URL</p>
                    <p className="text-xs font-mono font-bold text-slate-600 break-all select-all">{selectedFeedback.context?.url || 'N/A'}</p>
                  </div>
                </div>

                <div className="border-t border-slate-100 my-6" />

                {/* Actions / Admin Section */}
                <div className="space-y-4">
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Admin Status & Notes</h4>
                  
                  {/* Status Picker */}
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-slate-600">Status</Label>
                    <Select value={statusInput} onValueChange={(val: any) => setStatusInput(val)}>
                      <SelectTrigger className="h-10 border-slate-300 rounded-xl bg-white text-slate-700">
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
                      <Label className="text-xs font-bold text-slate-600">Internal Admin Notes</Label>
                      <span className="text-[10px] text-slate-400 italic">Not visible to regular users</span>
                    </div>
                    <Textarea
                      value={adminNotesInput}
                      onChange={(e) => setAdminNotesInput(e.target.value)}
                      placeholder="Add system triage details, task links, duplicate tickets reference, etc. Spacing and line breaks will be preserved."
                      rows={5}
                      className="border-slate-300 focus:border-[#8B5CF6] rounded-xl text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Action Footer */}
              <div className="p-6 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-3">
                <Button
                  onClick={() => setIsPanelOpen(false)}
                  variant="outline"
                  className="rounded-xl border-slate-300 text-slate-700 bg-white"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleSaveChanges}
                  disabled={updating}
                  className="bg-[#8B5CF6] hover:bg-[#7C3AED] text-white font-bold rounded-xl px-5 flex items-center gap-2"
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
    </div>
  );
}

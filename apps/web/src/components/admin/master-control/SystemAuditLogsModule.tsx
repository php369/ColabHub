import React, { useState, useEffect } from 'react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow
} from '@/components/ui/table';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { apiClient } from '@/utils/api';
import { useApiQuery } from '@/hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '@/lib/queryKeys';
import { EmptyState } from '@/components/ui/EmptyState';
import {
    FileText,
    Search,
    Download,
    ShieldAlert,
    UserCog,
    Database,
    ChevronDown,
    ChevronRight,
    ChevronLeft,
    Loader2,
    Filter
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MobileFilterSheet } from '@/components/ui/MobileFilterSheet';
import { DateRangePickerField } from '@/components/ui/CompactDateRangePicker';
import { StickyModuleHeader } from './StickyModuleHeader';
import { MobileDetailSheet } from '@/components/ui/MobileDetailSheet';

interface AuditLogEntry {
    _id: string;
    actor: { userId?: string; email?: string; role?: string; kind: 'user' | 'system' };
    action: string;
    entity: string;
    entityId?: string;
    before?: unknown;
    after?: unknown;
    termId?: string;
    createdAt: string;
}

interface AuditLogsProps {
    /** G10: Master Control's institute filter — undefined = every institute. */
    instituteId?: string;
    stickyOffset: number;
}

const PAGE_SIZE = 25;

const getActionIcon = (action: string) => {
    if (action.startsWith('unaudited.')) return <ShieldAlert className="w-4 h-4 text-warning" />;
    if (action.startsWith('user.') || action.includes('role')) return <UserCog className="w-4 h-4 text-info" />;
    if (action.includes('system') || action.includes('config')) return <ShieldAlert className="w-4 h-4 text-error" />;
    return <Database className="w-4 h-4 text-success" />;
};

const SystemAuditLogsModule = ({ instituteId, stickyOffset }: AuditLogsProps) => {
    const [skip, setSkip] = useState(0);
    const [expandedId, setExpandedId] = useState<string | null>(null);

    const [actorEmailFilter, setActorEmailFilter] = useState('');
    const [entityFilter, setEntityFilter] = useState('');
    const [actionFilter, setActionFilter] = useState('');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    const activeFilterCount = (entityFilter ? 1 : 0) + (dateFrom || dateTo ? 1 : 0) + (actorEmailFilter ? 1 : 0);
    const [detailLog, setDetailLog] = useState<AuditLogEntry | null>(null);

    const facetsQuery = useApiQuery<{ entities: string[]; actions: string[] }>(
        queryKeys.admin.auditFacets(),
        () => apiClient.get('/audit/facets'),
        { staleTime: staleTimes.config }
    );
    const facets = facetsQuery.data ?? { entities: [], actions: [] };

    // Filters (incl. skip, instituteId) are part of the query key (P9A.1
    // convention) — paging/filtering renders instantly from cache on a
    // revisit instead of refetching into a blank table. G10: `instituteId`
    // deliberately EXCLUDES rows with no `instituteId` when filtering to one
    // institute (only ~41 of 456 pre-G1 rows were backfilled) — "All"
    // (instituteId unset) is unaffected and still shows everything.
    const filterParams = {
        actorEmail: actorEmailFilter || '',
        entity: entityFilter || '',
        action: actionFilter || '',
        dateFrom: dateFrom || '',
        dateTo: dateTo || '',
        skip: String(skip),
    };
    const logsQuery = useApiQuery<{ logs: AuditLogEntry[]; total: number }>(
        queryKeys.admin.audit(filterParams, instituteId),
        () => apiClient.get('/audit', {
            actorEmail: actorEmailFilter || undefined,
            entity: entityFilter || undefined,
            action: actionFilter || undefined,
            dateFrom: dateFrom || undefined,
            dateTo: dateTo || undefined,
            instituteId: instituteId || undefined,
            limit: PAGE_SIZE,
            skip,
        }),
        { staleTime: staleTimes.live }
    );
    const logs = logsQuery.data?.logs ?? [];
    const total = logsQuery.data?.total ?? 0;
    const loading = logsQuery.isLoading;

    // Filter changes reset paging back to page 1 — a plain handler update
    // (not an effect) since it's a direct response to user input. The
    // exceptions are `actorEmailFilter` (debounced-feeling free text — an
    // effect keeps this consistent with the others without re-deriving the
    // reset on every keystroke handler) and `instituteId`, which comes from
    // the parent's picker, so it needs an effect to catch that external change.
    const updateFilter = (setter: (v: string) => void) => (value: string) => {
        setter(value);
        setSkip(0);
    };
    useEffect(() => { setSkip(0); }, [actorEmailFilter, instituteId]);

    // D9 fix: reuses the same date-range picker as window/term creation
    // (`showTime={false}` — audit-log filtering means "these calendar days,"
    // not a specific moment) instead of two independent native date inputs.
    const dateRangeValue = dateFrom && dateTo ? { start: dateFrom, end: dateTo } : null;
    const handleDateRangeChange = (range: { start: string; end: string }) => {
        setDateFrom(range.start);
        setDateTo(range.end);
        setSkip(0);
    };

    // P9A.7: deliberately NOT a useApiQuery/useApiMutation — a blob download
    // with nothing to cache, same justified exception as ExportsPage.tsx.
    const exportCsv = () => {
        const params = new URLSearchParams();
        if (actorEmailFilter) params.set('actorEmail', actorEmailFilter);
        if (entityFilter) params.set('entity', entityFilter);
        if (actionFilter) params.set('action', actionFilter);
        if (dateFrom) params.set('dateFrom', dateFrom);
        if (dateTo) params.set('dateTo', dateTo);
        if (instituteId) params.set('instituteId', instituteId);
        apiClient.get<Response>(`/audit/export.csv?${params.toString()}`).then(async (res) => {
            const blob = await (res.data as unknown as Response).blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        }).catch(() => undefined);
    };

    const page = Math.floor(skip / PAGE_SIZE) + 1;
    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

    return (
        <div className="space-y-6">
            <StickyModuleHeader offset={stickyOffset}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-2 min-w-0 flex-shrink-0">
                        <h2 className="text-lg sm:text-xl font-bold text-text truncate">System Audit Logs</h2>
                        {/* Compact notification-style count (D9) — a wide "442 Events" pill
                            read as a loud, oversized label for a number that just needs to be
                            understandable at a glance next to the title. */}
                        {total > 0 && (
                            <span className="flex-shrink-0 min-w-[22px] h-[22px] px-1.5 rounded-full bg-primary/10 text-primary text-[11px] font-bold flex items-center justify-center">
                                {total > 999 ? '999+' : total}
                            </span>
                        )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-3">
                        <div className="relative flex-1 min-w-0 xl:flex-initial">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-textSecondary" />
                            <Input
                                placeholder="Action contains..."
                                value={actionFilter}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateFilter(setActionFilter)(e.target.value)}
                                className="pl-9 w-full xl:w-56 h-10 bg-surface"
                            />
                        </div>

                        {/* Actor email — the old "global search" box doubled as this filter
                            (silently, no visible field of its own); now that global search is
                            gone (G10), it gets a real input like every other module's local search. */}
                        <div className="hidden sm:block relative flex-1 min-w-0 xl:flex-initial">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-textSecondary" />
                            <Input
                                placeholder="Actor email..."
                                value={actorEmailFilter}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateFilter(setActorEmailFilter)(e.target.value)}
                                className="pl-9 w-full xl:w-56 h-10 bg-surface"
                            />
                        </div>

                        {/* Entity + Date Range collapse into the filter-button+sheet pattern
                            below xl: (D9 fix round 2) — widened from sm: since these 4 controls
                            (search box excluded) don't fit at tablet/small-laptop widths either,
                            not just true mobile; same threshold used by every other module now. */}
                        <div className="hidden xl:flex items-center gap-3">
                            <Select
                                value={entityFilter}
                                onValueChange={(val) => updateFilter(setEntityFilter)(val === 'all' ? '' : val)}
                            >
                                <SelectTrigger className="w-44 h-10 bg-surface">
                                    <SelectValue placeholder="All entities" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All entities</SelectItem>
                                    {facets.entities.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}
                                </SelectContent>
                            </Select>
                            <DateRangePickerField
                                label=""
                                value={dateRangeValue}
                                onChange={handleDateRangeChange}
                                showTime={false}
                                className="w-56"
                            />
                        </div>

                        <Button
                            variant="outline"
                            className="xl:hidden h-10 px-3 flex-shrink-0 relative"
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

                        {/* Icon-only (D9 fix): "Export CSV" spelled out was wasted width next
                            to 4 other controls — a download icon reads as "export" on its own. */}
                        <Button variant="outline" size="icon" className="flex-shrink-0" onClick={exportCsv} aria-label="Export CSV">
                            <Download className="w-4 h-4" />
                        </Button>
                    </div>
                </div>
            </StickyModuleHeader>

            <MobileFilterSheet
                open={mobileFiltersOpen}
                onOpenChange={setMobileFiltersOpen}
                title="Filter Audit Logs"
                onApply={() => setMobileFiltersOpen(false)}
                onClear={() => { updateFilter(setEntityFilter)(''); updateFilter(setDateFrom)(''); updateFilter(setDateTo)(''); updateFilter(setActorEmailFilter)(''); }}
                categories={[
                    {
                        id: 'actorEmail',
                        label: 'Actor Email',
                        type: 'custom',
                        render: () => (
                            <Input
                                placeholder="Actor email..."
                                value={actorEmailFilter}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateFilter(setActorEmailFilter)(e.target.value)}
                                className="w-full h-10 bg-surface"
                            />
                        ),
                    },
                    {
                        id: 'entity',
                        label: 'Entity',
                        type: 'radio',
                        value: entityFilter || 'all',
                        onChange: (val) => updateFilter(setEntityFilter)(val === 'all' ? '' : val),
                        options: [{ value: 'all', label: 'All entities' }, ...facets.entities.map((e) => ({ value: e, label: e }))],
                    },
                    {
                        id: 'dateRange',
                        label: 'Date Range',
                        type: 'custom',
                        render: () => (
                            <DateRangePickerField
                                label=""
                                value={dateRangeValue}
                                onChange={handleDateRangeChange}
                                showTime={false}
                                className="w-full"
                            />
                        ),
                    },
                ]}
            />

            <div className="hidden md:block rounded-xl border border-border bg-surface overflow-hidden shadow-sm">
                <Table>
                    <TableHeader className="bg-surfaceAlt/50">
                        <TableRow>
                            <TableHead className="w-8" />
                            <TableHead>Action</TableHead>
                            <TableHead>Actor</TableHead>
                            <TableHead>Entity</TableHead>
                            <TableHead className="text-right">Timestamp</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {loading ? (
                            <TableRow>
                                <TableCell colSpan={5} className="h-48 text-center text-textSecondary">
                                    <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />
                                    Loading logs...
                                </TableCell>
                            </TableRow>
                        ) : logsQuery.isError ? (
                            <TableRow>
                                <TableCell colSpan={5}>
                                    <EmptyState variant="error" size="sm" title="Couldn't load audit logs"
                                        description="Something went wrong while fetching the audit log."
                                        action={<Button size="sm" onClick={() => logsQuery.refetch()}>Retry</Button>} />
                                </TableCell>
                            </TableRow>
                        ) : logs.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={5}>
                                    <EmptyState
                                        variant={actorEmailFilter || entityFilter || actionFilter || dateFrom || dateTo ? 'filtered-out' : 'empty'}
                                        size="sm" title="No logs found" description="No audit events match your current filters." />
                                </TableCell>
                            </TableRow>
                        ) : (
                            logs.map((log) => {
                                const expanded = expandedId === log._id;
                                const hasDiff = log.before !== undefined || log.after !== undefined;
                                return (
                                    <React.Fragment key={log._id}>
                                        <TableRow
                                            className={`group hover:bg-surfaceAlt/50 ${hasDiff ? 'cursor-pointer' : ''}`}
                                            onClick={() => hasDiff && setExpandedId(expanded ? null : log._id)}
                                        >
                                            <TableCell>
                                                {hasDiff && (expanded ? <ChevronDown className="w-4 h-4 text-textSecondary" /> : <ChevronRight className="w-4 h-4 text-textSecondary" />)}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-3">
                                                    <div className="p-2 bg-surfaceAlt rounded-lg group-hover:bg-surface transition-colors">
                                                        {getActionIcon(log.action)}
                                                    </div>
                                                    <span className="font-mono text-xs font-bold text-textSecondary">{log.action}</span>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="font-medium text-text">
                                                    {log.actor?.kind === 'system' ? 'System' : (log.actor?.email || 'Unknown')}
                                                </div>
                                                {log.actor?.role && <div className="text-xs text-textSecondary capitalize">{log.actor.role}</div>}
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant="outline" className="bg-surfaceAlt text-textSecondary border-border">
                                                    {log.entity}{log.entityId ? ` · ${log.entityId.slice(-6)}` : ''}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-right text-sm text-textSecondary">
                                                {new Date(log.createdAt).toLocaleString()}
                                            </TableCell>
                                        </TableRow>
                                        {expanded && (
                                            <TableRow>
                                                <TableCell colSpan={5} className="bg-surfaceAlt/70">
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-2">
                                                        <div>
                                                            <div className="text-xs font-bold text-textSecondary uppercase mb-1">Before</div>
                                                            <pre className="text-xs bg-surface border border-border rounded-lg p-3 overflow-auto max-h-64">
                                                                {log.before !== undefined ? JSON.stringify(log.before, null, 2) : '—'}
                                                            </pre>
                                                        </div>
                                                        <div>
                                                            <div className="text-xs font-bold text-textSecondary uppercase mb-1">After</div>
                                                            <pre className="text-xs bg-surface border border-border rounded-lg p-3 overflow-auto max-h-64">
                                                                {log.after !== undefined ? JSON.stringify(log.after, null, 2) : '—'}
                                                            </pre>
                                                        </div>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        )}
                                    </React.Fragment>
                                );
                            })
                        )}
                    </TableBody>
                </Table>
            </div>

            <div className="md:hidden space-y-3">
                {loading ? (
                    <div className="h-32 flex items-center justify-center gap-2 text-textSecondary">
                        <Loader2 className="w-5 h-5 animate-spin" /> Loading logs...
                    </div>
                ) : logsQuery.isError ? (
                    <EmptyState variant="error" size="sm" title="Couldn't load audit logs"
                        description="Something went wrong while fetching the audit log."
                        action={<Button size="sm" onClick={() => logsQuery.refetch()}>Retry</Button>} />
                ) : logs.length === 0 ? (
                    <EmptyState
                        variant={actorEmailFilter || entityFilter || actionFilter || dateFrom || dateTo ? 'filtered-out' : 'empty'}
                        size="sm" title="No logs found" description="No audit events match your current filters." />
                ) : (
                    logs.map((log) => (
                        // Tapping opens the full detail sheet (D9) — the desktop
                        // inline-expand-to-diff pattern doesn't translate to a
                        // compact mobile row, so mobile always goes to the sheet.
                        <button
                            key={log._id}
                            onClick={() => setDetailLog(log)}
                            className="w-full text-left rounded-xl border border-border bg-surface p-4 shadow-sm active:bg-surfaceAlt/50 transition-colors"
                        >
                            {/* Compact = identity only (D9) — actor, entity, and the
                                before/after diff are all in the detail sheet. */}
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                    <div className="p-1.5 bg-surfaceAlt rounded-lg flex-shrink-0">
                                        {getActionIcon(log.action)}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="font-mono text-xs font-bold text-textSecondary truncate">{log.action}</div>
                                        <div className="text-xs text-textSecondary mt-0.5">{new Date(log.createdAt).toLocaleString()}</div>
                                    </div>
                                </div>
                                <ChevronRight className="w-4 h-4 text-textSecondary flex-shrink-0" />
                            </div>
                        </button>
                    ))
                )}
            </div>

            {!loading && total > PAGE_SIZE && (
                <div className="flex items-center justify-between px-4 py-3 border border-border rounded-xl bg-surface">
                    <span className="text-xs text-textSecondary">Page {page} of {pageCount}</span>
                    <div className="flex gap-2">
                        <Button variant="outline" size="sm" disabled={skip === 0} onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}>
                            <ChevronLeft className="w-4 h-4" />
                        </Button>
                        <Button variant="outline" size="sm" disabled={skip + PAGE_SIZE >= total} onClick={() => setSkip(skip + PAGE_SIZE)}>
                            <ChevronRight className="w-4 h-4" />
                        </Button>
                    </div>
                </div>
            )}

            <MobileDetailSheet
                open={!!detailLog}
                onOpenChange={(o) => !o && setDetailLog(null)}
                title="Audit Log Entry"
            >
                {detailLog && (
                    <div className="space-y-5">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-surfaceAlt rounded-xl flex-shrink-0">
                                {getActionIcon(detailLog.action)}
                            </div>
                            <div className="min-w-0">
                                <div className="font-mono text-sm font-bold text-text break-all">{detailLog.action}</div>
                                <div className="text-xs text-textSecondary mt-0.5">{new Date(detailLog.createdAt).toLocaleString()}</div>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Actor</div>
                                <div className="text-sm text-text break-words">
                                    {detailLog.actor?.kind === 'system' ? 'System' : (detailLog.actor?.email || 'Unknown')}
                                </div>
                                {detailLog.actor?.role && <div className="text-xs text-textSecondary capitalize mt-0.5">{detailLog.actor.role}</div>}
                            </div>
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Entity</div>
                                <div className="text-sm text-text break-words">
                                    {detailLog.entity}{detailLog.entityId ? ` · ${detailLog.entityId.slice(-6)}` : ''}
                                </div>
                            </div>
                        </div>

                        {(detailLog.before !== undefined || detailLog.after !== undefined) && (
                            <div className="space-y-4">
                                <div>
                                    <div className="text-xs font-bold text-textSecondary uppercase mb-1.5">Before</div>
                                    <pre className="text-xs bg-surfaceAlt border border-border rounded-lg p-3 overflow-auto max-h-64 whitespace-pre-wrap break-words">
                                        {detailLog.before !== undefined ? JSON.stringify(detailLog.before, null, 2) : '—'}
                                    </pre>
                                </div>
                                <div>
                                    <div className="text-xs font-bold text-textSecondary uppercase mb-1.5">After</div>
                                    <pre className="text-xs bg-surfaceAlt border border-border rounded-lg p-3 overflow-auto max-h-64 whitespace-pre-wrap break-words">
                                        {detailLog.after !== undefined ? JSON.stringify(detailLog.after, null, 2) : '—'}
                                    </pre>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </MobileDetailSheet>
        </div>
    );
};

export default SystemAuditLogsModule;

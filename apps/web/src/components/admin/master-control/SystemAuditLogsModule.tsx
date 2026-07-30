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
    Loader2
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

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
    searchQuery: string;
}

const PAGE_SIZE = 25;

const getActionIcon = (action: string) => {
    if (action.startsWith('unaudited.')) return <ShieldAlert className="w-4 h-4 text-warning" />;
    if (action.startsWith('user.') || action.includes('role')) return <UserCog className="w-4 h-4 text-info" />;
    if (action.includes('system') || action.includes('config')) return <ShieldAlert className="w-4 h-4 text-error" />;
    return <Database className="w-4 h-4 text-success" />;
};

const SystemAuditLogsModule = ({ searchQuery }: AuditLogsProps) => {
    const [skip, setSkip] = useState(0);
    const [expandedId, setExpandedId] = useState<string | null>(null);

    const [entityFilter, setEntityFilter] = useState('');
    const [actionFilter, setActionFilter] = useState('');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');

    const facetsQuery = useApiQuery<{ entities: string[]; actions: string[] }>(
        queryKeys.admin.auditFacets(),
        () => apiClient.get('/audit/facets'),
        { staleTime: staleTimes.config }
    );
    const facets = facetsQuery.data ?? { entities: [], actions: [] };

    // Filters (incl. skip) are part of the query key (P9A.1 convention) —
    // paging/filtering renders instantly from cache on a revisit instead of
    // refetching into a blank table.
    const filterParams = {
        actorEmail: searchQuery || '',
        entity: entityFilter || '',
        action: actionFilter || '',
        dateFrom: dateFrom || '',
        dateTo: dateTo || '',
        skip: String(skip),
    };
    const logsQuery = useApiQuery<{ logs: AuditLogEntry[]; total: number }>(
        queryKeys.admin.audit(filterParams),
        () => apiClient.get('/audit', {
            actorEmail: searchQuery || undefined,
            entity: entityFilter || undefined,
            action: actionFilter || undefined,
            dateFrom: dateFrom || undefined,
            dateTo: dateTo || undefined,
            limit: PAGE_SIZE,
            skip,
        }),
        { staleTime: staleTimes.live }
    );
    const logs = logsQuery.data?.logs ?? [];
    const total = logsQuery.data?.total ?? 0;
    const loading = logsQuery.isLoading;

    // Filter changes reset paging back to page 1 — a plain handler update
    // (not an effect) since it's a direct response to user input. The one
    // exception is `searchQuery`, which comes from the parent's global search
    // box, so it still needs an effect to catch that external change.
    const updateFilter = (setter: (v: string) => void) => (value: string) => {
        setter(value);
        setSkip(0);
    };
    useEffect(() => { setSkip(0); }, [searchQuery]);

    // P9A.7: deliberately NOT a useApiQuery/useApiMutation — a blob download
    // with nothing to cache, same justified exception as ExportsPage.tsx.
    const exportCsv = () => {
        const params = new URLSearchParams();
        if (searchQuery) params.set('actorEmail', searchQuery);
        if (entityFilter) params.set('entity', entityFilter);
        if (actionFilter) params.set('action', actionFilter);
        if (dateFrom) params.set('dateFrom', dateFrom);
        if (dateTo) params.set('dateTo', dateTo);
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
            <div className="flex flex-col sm:flex-row justify-between gap-4">
                <div className="flex items-center gap-2">
                    <h2 className="text-xl font-bold text-text">System Audit Logs</h2>
                    <Badge variant="secondary" className="bg-surfaceAlt text-textSecondary">
                        {total} Events
                    </Badge>
                </div>

                <Button variant="outline" className="gap-2" onClick={exportCsv}>
                    <Download className="w-4 h-4" /> Export CSV
                </Button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-textSecondary" />
                    <Input
                        placeholder="Action contains..."
                        value={actionFilter}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateFilter(setActionFilter)(e.target.value)}
                        className="pl-9 w-56 h-10 bg-surface"
                    />
                </div>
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
                <Input
                    type="date"
                    value={dateFrom}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateFilter(setDateFrom)(e.target.value)}
                    className="w-40 h-10 bg-surface"
                />
                <span className="text-textSecondary text-sm">to</span>
                <Input
                    type="date"
                    value={dateTo}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateFilter(setDateTo)(e.target.value)}
                    className="w-40 h-10 bg-surface"
                />
            </div>

            <div className="rounded-xl border border-border bg-surface overflow-hidden shadow-sm">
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
                                        variant={searchQuery || entityFilter || actionFilter || dateFrom || dateTo ? 'filtered-out' : 'empty'}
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

                {!loading && total > PAGE_SIZE && (
                    <div className="flex items-center justify-between px-4 py-3 border-t border-border">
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
            </div>
        </div>
    );
};

export default SystemAuditLogsModule;

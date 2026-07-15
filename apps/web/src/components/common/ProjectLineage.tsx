import { useQuery } from '@tanstack/react-query';
import { ArrowRight, GitBranch } from 'lucide-react';
import { api } from '../../utils/api';
import { cn } from '../../lib/utils';

interface LineageNode {
  _id: string;
  projectId: string;
  title: string;
  termLabel: string;
  trackLabel: string;
  isCurrent: boolean;
}

/**
 * P7 (D6/D7) — project lineage chain (e.g. IDP → UROP → Capstone), rendered
 * as a compact breadcrumb. Fetches /projects/:id/lineage, which walks
 * Project.parentProjectId both up and down so this renders identically
 * whether opened from the original project or a later continuation. Renders
 * nothing for a project with no carry-forward history (the common case) or
 * if the caller isn't authorized to see the chain.
 */
export function ProjectLineage({ projectId }: { projectId: string }) {
  const { data } = useQuery({
    queryKey: ['project-lineage', projectId],
    queryFn: async () => {
      const res = await api.get<LineageNode[]>(`/projects/${projectId}/lineage`);
      return res.success ? (res.data ?? []) : [];
    },
    enabled: !!projectId,
    retry: false,
  });

  if (!data || data.length <= 1) return null;

  return (
    <div className="mt-4 rounded-lg border border-border bg-muted/30 p-3">
      <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <GitBranch className="h-3.5 w-3.5" />
        Project continuity
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        {data.map((node, i) => (
          <span key={node._id} className="flex items-center gap-1.5">
            {i > 0 && <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
            <span
              className={cn(
                'rounded-md px-2 py-1',
                node.isCurrent ? 'bg-primary/10 font-semibold text-primary' : 'text-muted-foreground'
              )}
              title={`${node.projectId}${node.termLabel ? ` · ${node.termLabel}` : ''}`}
            >
              {node.trackLabel ? `${node.trackLabel} · ` : ''}{node.title}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

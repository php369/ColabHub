import { Plus, Lightbulb, Target, Users, BookOpen } from 'lucide-react';
import { Button } from '../../../components/ui/Button';

interface ActiveProposalEmptyStateProps {
    onCreate: () => void;
}

export function ActiveProposalEmptyState({ onCreate }: ActiveProposalEmptyStateProps) {
    return (
        <div className="w-full flex-1 md:min-h-[500px] flex flex-col">
            <div className="h-full w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40">
                <div className="h-full w-full p-8 md:p-12 flex flex-col items-center justify-center text-center">
                    <div className="p-4 rounded-2xl bg-slate-100 dark:bg-slate-800 mb-6">
                        <Lightbulb className="w-8 h-8 text-slate-400 dark:text-slate-500" strokeWidth={1.5} />
                    </div>

                    <h2 className="text-2xl font-semibold text-slate-900 dark:text-white mb-3">
                        Propose Your Next Project
                    </h2>

                    <p className="text-slate-500 dark:text-slate-400 max-w-md mb-8 leading-relaxed">
                        The proposal window is now open. Define your research objectives, set prerequisites, and find the perfect student candidates to collaborate with.
                    </p>

                    <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 mb-8 text-sm text-slate-500 dark:text-slate-400">
                        <div className="flex items-center gap-1.5">
                            <Target className="w-4 h-4" />
                            <span>Define Scope</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <Users className="w-4 h-4" />
                            <span>Select Team</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <BookOpen className="w-4 h-4" />
                            <span>Publish Research</span>
                        </div>
                    </div>

                    <Button onClick={onCreate} size="lg">
                        <Plus className="w-4 h-4 mr-2" />
                        Create Project Proposal
                    </Button>
                </div>
            </div>
        </div>
    );
}

import { useEffect, useState } from 'react';
import { AlertCircle, Lock } from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from '../../../components/ui/dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '../../../components/ui/select';

import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Textarea } from '../../../components/ui/Textarea';
import { Label } from '../../../components/ui/label';
import { Badge } from '../../../components/ui/Badge';

import { Project, projectTypeLabel } from '../types';
import type { ActiveTrackOption } from '../../../hooks/useActiveTracks';

interface ProjectFormProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    project?: Project | null;
    onSubmit: (data: { title: string; brief: string; prerequisites: string; trackId: string }) => Promise<void>;
    loading: boolean;
    /** The proposer's own department — the project inherits it (read-only here). */
    userDepartment?: string;
    availableTracks: ActiveTrackOption[];
    readOnly?: boolean;
}

export function ProjectForm({
    open,
    onOpenChange,
    project,
    onSubmit,
    loading,
    userDepartment,
    availableTracks,
    readOnly = false
}: ProjectFormProps) {
    const [formData, setFormData] = useState({
        title: '',
        brief: '',
        prerequisites: '',
        trackId: '',
    });

    useEffect(() => {
        if (project) {
            setFormData({
                title: project.title,
                brief: project.brief,
                prerequisites: project.prerequisites || '',
                trackId: project.trackId,
            });
        } else {
            setFormData({
                title: '',
                brief: '',
                prerequisites: '',
                trackId: availableTracks[0]?.trackId ?? '',
            });
        }
    }, [project, open, availableTracks]);

    // Shown read-only: an existing project keeps the department it was filed
    // under; a new one inherits the proposer's profile department.
    const departmentLabel = (project ? project.department : userDepartment) || '—';

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        await onSubmit(formData);
    };

    const isEditing = !!project;
    const isTrackAvailable = (trackId: string) => availableTracks.some(t => t.trackId === trackId);
    const canSubmit = !!formData.trackId && (isEditing || isTrackAvailable(formData.trackId));

    const handleOpenChange = (next: boolean) => {
        if (loading) return;
        onOpenChange(next);
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="sm:max-w-[600px]">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 font-heading text-xl font-semibold text-text">
                        {readOnly ? 'Project details' : (isEditing ? 'Edit project' : 'Create project')}
                        {isEditing && project && (
                            <Badge variant="outline" className="ml-2 border-primary/20 bg-primary/10 text-xs font-normal text-primary">
                                {projectTypeLabel(project)}
                            </Badge>
                        )}
                    </DialogTitle>
                    <DialogDescription>
                        {readOnly
                            ? 'View the details of this project proposal.'
                            : (isEditing ? 'Update your project proposal.' : 'Add a new research project for students to discover.')}
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className={`space-y-6 py-4 transition-opacity duration-200 ${loading ? 'pointer-events-none opacity-60' : ''}`}>
                    <div className="space-y-2">
                        <Label htmlFor="track">Track</Label>
                        {isEditing || readOnly ? (
                            <Input
                                id="track"
                                value={project ? projectTypeLabel(project) : ''}
                                disabled
                                className="disabled:cursor-not-allowed disabled:opacity-70"
                            />
                        ) : availableTracks.length > 0 ? (
                            <Select
                                value={formData.trackId}
                                onValueChange={(trackId) => setFormData({ ...formData, trackId })}
                                disabled={loading}
                            >
                                <SelectTrigger id="track">
                                    <SelectValue placeholder="Select a track" />
                                </SelectTrigger>
                                <SelectContent>
                                    {availableTracks.map((t) => (
                                        <SelectItem key={t.trackId} value={t.trackId}>{t.code}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        ) : (
                            <div className="mt-1 flex items-center gap-2 rounded-lg bg-warning/10 p-2 text-xs text-warning">
                                <AlertCircle className="h-3 w-3" />
                                <span>No proposal window is currently open.</span>
                                <Lock className="ml-auto h-3 w-3" />
                            </div>
                        )}
                    </div>

                    <div className="space-y-4">
                        <div className="grid gap-2">
                            <Label htmlFor="title">Project title</Label>
                            <Input
                                id="title"
                                value={formData.title}
                                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                placeholder="e.g. AI-driven smart grid optimisation"
                                required
                                maxLength={200}
                                disabled={readOnly || loading}
                            />
                        </div>

                        <div className="grid gap-2">
                            <Label htmlFor="brief">Brief description</Label>
                            <Textarea
                                id="brief"
                                value={formData.brief}
                                onChange={(e) => setFormData({ ...formData, brief: e.target.value })}
                                placeholder="Describe the project goals, methodology, and expected outcomes."
                                required
                                rows={5}
                                maxLength={1000}
                                disabled={readOnly || loading}
                                className="resize-none"
                            />
                            {!readOnly && <p className="text-right text-xs text-textSecondary">{formData.brief.length}/1000</p>}
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="grid gap-2">
                                <Label htmlFor="department">Department</Label>
                                <Input
                                    id="department"
                                    value={departmentLabel}
                                    disabled
                                    className="disabled:cursor-not-allowed disabled:opacity-70"
                                />
                                {!readOnly && (
                                    <p className="text-xs text-textSecondary">
                                        {project ? 'Set when this project was proposed.' : 'From your faculty profile.'}
                                    </p>
                                )}
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="prerequisites">Prerequisites <span className="font-normal text-textSecondary">(optional)</span></Label>
                                <Input
                                    id="prerequisites"
                                    value={formData.prerequisites}
                                    onChange={(e) => setFormData({ ...formData, prerequisites: e.target.value })}
                                    placeholder="e.g. Python, statistics"
                                    disabled={readOnly || loading}
                                    maxLength={1000}
                                />
                            </div>
                        </div>
                    </div>

                    <DialogFooter className="gap-2 pt-4 sm:gap-0">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={loading}
                            className="mt-2 sm:mt-0"
                        >
                            {readOnly ? 'Close' : 'Cancel'}
                        </Button>
                        {!readOnly && (
                            <Button
                                type="submit"
                                variant="primary"
                                loading={loading}
                                disabled={!canSubmit}
                                className="min-w-[9rem]"
                            >
                                {isEditing ? 'Save changes' : 'Create project'}
                            </Button>
                        )}
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

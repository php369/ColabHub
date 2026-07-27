import { motion } from 'framer-motion';
import { Award } from 'lucide-react';
import { TrackOption } from '../../types';

interface GradeReleaseSectionProps {
  trackOptions: TrackOption[];
  releasedGrades: Record<string, boolean>;
  onReleaseGrades: (option: TrackOption) => void;
}

export function GradeReleaseSection({ trackOptions, releasedGrades, onReleaseGrades }: GradeReleaseSectionProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-surface rounded-xl shadow-md border border-border p-6 mb-8"
    >
      <h2 className="text-xl font-bold text-text mb-4 flex items-center gap-2">
        <Award className="w-6 h-6 text-success" />
        Release Final Grades
      </h2>
      <p className="text-textSecondary mb-6">
        Release final grades to students. This will make all completed evaluations visible to students as their total score out of 100.
      </p>
      <div className="grid md:grid-cols-3 gap-4">
        {trackOptions.map((option) => {
          const isReleased = releasedGrades[option.track._id];
          return (
            <div key={option.track._id} className="p-6 border-2 border-border rounded-lg text-center">
              <h3 className="font-bold text-lg text-text mb-4">{option.label}</h3>
              <button
                onClick={() => onReleaseGrades(option)}
                disabled={isReleased}
                className={`w-full px-6 py-3 rounded-lg font-medium transition-colors ${
                  isReleased
                    ? 'bg-surfaceAlt text-textSecondary cursor-not-allowed'
                    : 'bg-success text-white hover:bg-success/90'
                }`}
              >
                {isReleased ? 'Grades Released' : 'Release Final Grades'}
              </button>
              <p className="text-sm text-textSecondary mt-2">
                {isReleased
                  ? 'Final grades have been released to students'
                  : 'Students will see their total score out of 100'
                }
              </p>
            </div>
          );
        })}
        {trackOptions.length === 0 && (
          <p className="text-sm text-textSecondary col-span-3 text-center py-4">
            No finalized tracks available for the active term.
          </p>
        )}
      </div>
    </motion.div>
  );
}

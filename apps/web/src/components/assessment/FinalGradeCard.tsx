import { motion } from 'framer-motion';
import { Award, Trophy } from 'lucide-react';

interface FinalGradeCardProps {
  totalScore: number;
  maxScore?: number;
  isReleased: boolean;
  className?: string;
}

export function FinalGradeCard({ 
  totalScore, 
  maxScore = 100, 
  isReleased, 
  className = "" 
}: FinalGradeCardProps) {
  if (!isReleased) return null;

  // Calculate grade percentage and determine color. Collapsed onto the app's
  // three semantic tiers (success/warning/error) rather than a 5-hue raw
  // Tailwind scale — the label text below still keeps its finer 5-tier read.
  const percentage = (totalScore / maxScore) * 100;
  const getGradeColor = () => {
    if (percentage >= 80) return 'text-success';
    if (percentage >= 60) return 'text-warning';
    return 'text-error';
  };

  const getGradeBg = () => {
    if (percentage >= 80) return 'from-success/10 to-success/5 border-success/20';
    if (percentage >= 60) return 'from-warning/10 to-warning/5 border-warning/20';
    return 'from-error/10 to-error/5 border-error/20';
  };

  const getGradeLabel = () => {
    if (percentage >= 90) return 'Excellent';
    if (percentage >= 80) return 'Very Good';
    if (percentage >= 70) return 'Good';
    if (percentage >= 60) return 'Satisfactory';
    return 'Needs Improvement';
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className={`p-6 bg-gradient-to-r ${getGradeBg()} rounded-lg border-2 ${className}`}
    >
      <div className="text-center">
        <div className="flex items-center justify-center gap-3 mb-4">
          {percentage >= 80 ? (
            <Trophy className="w-8 h-8 text-warning" />
          ) : (
            <Award className="w-8 h-8 text-primary" />
          )}
          <h4 className="text-2xl font-bold text-text">Final Grade Released</h4>
        </div>

        <div className={`text-6xl font-bold ${getGradeColor()} mb-2`}>
          {totalScore}/{maxScore}
        </div>

        <div className="mb-4">
          <div className={`inline-block px-4 py-2 rounded-full text-lg font-semibold ${getGradeColor()} bg-surface/50`}>
            {getGradeLabel()} ({percentage.toFixed(1)}%)
          </div>
        </div>

        <p className="text-textSecondary">
          🎉 Congratulations! Your assessment has been completed and your final grade is now available.
        </p>
      </div>
    </motion.div>
  );
}
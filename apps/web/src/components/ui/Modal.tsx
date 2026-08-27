import { ReactNode } from 'react';
import { cn } from '../../lib/utils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from './dialog';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
  title?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  className?: string;
  bodyClassName?: string;
}

export function Modal({ isOpen, onClose, children, title, size = 'md', className, bodyClassName }: ModalProps) {

  const sizeClasses = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    full: 'max-w-full mx-4',
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className={cn(
          sizeClasses[size],
          className,
          'flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0',
        )}
      >
        {title && (
          <DialogHeader className="shrink-0 space-y-0 border-b border-border px-6 pb-4 pt-6">
            <DialogTitle className="font-heading text-xl font-bold tracking-tight">{title}</DialogTitle>
          </DialogHeader>
        )}
        <div
          className={cn(
            'min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5',
            !title && 'pt-6',
            bodyClassName,
          )}
        >
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}

import { Component, ReactNode } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { logger } from '../utils/logger';
import { Button } from './ui/Button';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
}

interface State {
  hasError: boolean;
  error?: Error;
  errorInfo?: React.ErrorInfo;
}

/**
 * Error Boundary Component
 * Catches JavaScript errors anywhere in the child component tree
 */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    // Update state so the next render will show the fallback UI
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // Log error to console in development
    if (import.meta.env.DEV) {
      console.error('Error caught by boundary:', error, errorInfo);
    }

    // Log to error tracking service (Sentry, etc.)
    logger.error('React Error Boundary caught an error', {
      error: error.message,
      stack: error.stack,
      componentStack: errorInfo.componentStack,
    });

    // Check for chunk loading failures (common after deployments or inactivity)
    if (error.message.includes('Failed to fetch dynamically imported module')) {
      // Prevent infinite reload loops check session storage
      const isReloaded = sessionStorage.getItem('chunk_reload');
      if (!isReloaded) {
        sessionStorage.setItem('chunk_reload', 'true');
        window.location.reload();
        return;
      } else {
        // Clear flag if we already reloaded once and it still failed
        sessionStorage.removeItem('chunk_reload');
      }
    }

    // Call custom error handler if provided
    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    }

    // Update state with error info
    this.setState({
      error,
      errorInfo,
    });
  }

  handleReset = () => {
    // Hard reload to clear any stale state or caches
    window.location.reload();
    // this.setState({ hasError: false, error: undefined, errorInfo: undefined });
  };

  handleGoHome = () => {
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      // Custom fallback UI
      if (this.props.fallback) {
        return this.props.fallback;
      }

      // Default fallback UI
      return (
        <div className="relative min-h-screen flex items-center justify-center overflow-hidden bg-background text-text p-6">
          {/* CSS backdrop: radial brand tint + masked grid — theme-aware via tokens */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_55%_50%_at_50%_0%,color-mix(in_oklch,var(--primary)_6%,transparent),transparent_70%)]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,color-mix(in_oklch,var(--border)_55%,transparent)_1px,transparent_1px),linear-gradient(to_bottom,color-mix(in_oklch,var(--border)_55%,transparent)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_0%,black,transparent_75%)]"
          />

          <div className="relative w-full max-w-lg animate-fade-in-up opacity-0 motion-reduce:animate-none motion-reduce:opacity-100">
            <div className="rounded-lg border border-border bg-surface p-8 sm:p-10 shadow-[0_40px_80px_-40px_rgba(0,0,0,0.35)]">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-error/10 text-error">
                <AlertTriangle className="h-6 w-6" aria-hidden />
              </div>

              <h1 className="mt-6 font-heading text-2xl font-semibold tracking-tight text-text">
                Something went wrong
              </h1>
              <p className="mt-3 text-textSecondary leading-relaxed">
                This page ran into an unexpected error and couldn&rsquo;t finish loading. The problem
                has been logged, and our team will look into it. Reloading the page will often get you
                moving again.
              </p>

              {/* Error Details (Development Only) */}
              {import.meta.env.DEV && this.state.error && (
                <details className="mt-6 rounded-md border border-border bg-surfaceAlt p-4 text-left">
                  <summary className="cursor-pointer text-sm font-medium text-text">
                    Error details (dev only)
                  </summary>
                  <div className="mt-3 max-h-48 overflow-auto font-mono text-xs text-textSecondary">
                    <p className="mb-2 text-error">{this.state.error.message}</p>
                    <pre className="whitespace-pre-wrap">{this.state.error.stack}</pre>
                  </div>
                </details>
              )}

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button variant="primary" className="sm:flex-1" onClick={this.handleReset}>
                  <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
                  Reload page
                </Button>
                <Button variant="default" className="sm:flex-1" onClick={this.handleGoHome}>
                  <Home className="mr-2 h-4 w-4" aria-hidden />
                  Back to home
                </Button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

/**
 * Hook-based error boundary wrapper
 * Usage: <ErrorBoundaryWrapper><YourComponent /></ErrorBoundaryWrapper>
 */
export function ErrorBoundaryWrapper({ children }: { children: ReactNode }) {
  return <ErrorBoundary>{children}</ErrorBoundary>;
}

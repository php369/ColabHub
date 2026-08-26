import type { ReactNode } from 'react';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { PageHeader } from '@/components/layout/PageHeader';
import { FillHeightPageRoot } from '@/components/layout/PageEmptyRegion';
import { TabNav, type ModuleTab } from './TabNav';

interface MasterControlShellProps {
  title: string;
  icon: ReactNode;
  actions?: ReactNode;
  tabs: ModuleTab[];
  activeTab: string;
  onTabChange: (id: string) => void;
  children: ReactNode;
}

/** Shared fill-height layout for Master Control + Institute Registry. */
export function MasterControlShell({
  title,
  icon,
  actions,
  tabs,
  activeTab,
  onTabChange,
  children,
}: MasterControlShellProps) {
  return (
    <FillHeightPageRoot>
      <Tabs
        value={activeTab}
        onValueChange={onTabChange}
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <PageHeader
          title={title}
          icon={icon}
          iconVariant="bare"
          actions={actions}
          fillHeight
        />

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:px-6 lg:pb-6">
          <div className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col">
            <div className="shrink-0 pb-3">
              <TabNav tabs={tabs} activeTab={activeTab} onSelect={onTabChange} />
            </div>
            <div className="relative min-h-0 flex-1 overflow-hidden">
              {children}
            </div>
          </div>
        </div>
      </Tabs>
    </FillHeightPageRoot>
  );
}

export { TabsContent };

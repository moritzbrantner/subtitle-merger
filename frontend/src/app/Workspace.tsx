import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@moritzbrantner/ui'
import { useSyncExternalStore, type ReactNode } from 'react'

import type { AppMessages } from '../localization'

const narrow = window.matchMedia('(max-width: 850px)')
function subscribe(listener: () => void) {
  narrow.addEventListener('change', listener)
  return () => narrow.removeEventListener('change', listener)
}

export function Workspace({
  monitor,
  sidebar,
  timeline,
  messages,
}: {
  monitor: ReactNode
  sidebar: ReactNode
  timeline: ReactNode
  messages: AppMessages
}) {
  const stacked = useSyncExternalStore(subscribe, () => narrow.matches)
  return (
    <div className="editor-content">
      <ResizablePanelGroup orientation="vertical">
        <ResizablePanel minSize={stacked ? 630 : 260}>
          <ResizablePanelGroup orientation={stacked ? 'vertical' : 'horizontal'}>
            <ResizablePanel minSize={stacked ? 214 : 410}>{monitor}</ResizablePanel>
            <ResizableHandle className="workspace-divider" aria-label={messages.sourceTrack} />
            <ResizablePanel defaultSize={stacked ? '58%' : '35%'} minSize={stacked ? 306 : 390}>
              {sidebar}
            </ResizablePanel>
          </ResizablePanelGroup>
        </ResizablePanel>
        <ResizableHandle className="workspace-divider" aria-label={messages.timelineLabel} />
        <ResizablePanel defaultSize={stacked ? 320 : '41%'} minSize={190}>
          {timeline}
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  )
}

import { createHashRouter, RouterProvider } from 'react-router'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { DiscoverPage } from '@/pages/DiscoverPage'
import { LibraryPage } from '@/pages/LibraryPage'
import { ReaderPage } from '@/pages/ReaderPage'
import { StatsPage } from '@/pages/StatsPage'
import { WordsPage } from '@/pages/WordsPage'

// Hash routing works on any static host (no server rewrites needed).
const router = createHashRouter([
  { path: '/', element: <LibraryPage /> },
  { path: '/read/:id', element: <ReaderPage /> },
  { path: '/discover', element: <DiscoverPage /> },
  { path: '/words', element: <WordsPage /> },
  { path: '/stats', element: <StatsPage /> },
])

export default function App() {
  return (
    <ThemeProvider>
      <TooltipProvider delayDuration={500}>
        <RouterProvider router={router} />
        <Toaster position="bottom-center" />
      </TooltipProvider>
    </ThemeProvider>
  )
}

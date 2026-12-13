import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import App from './modules/app-layout'
import { SettingsProvider, initTheme } from './atoms/settings'
import './i18n'
import './index.css'
import { useMobile } from './hooks/useMobile'
import { preloadLazyComponents } from './lib/lazy'

initTheme()

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <SettingsProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/timeline/:timelineId/:feedId?/:entryId?" element={<App />} />
            <Route path="/discover" element={<App />} />
            <Route path="*" element={<Navigate to="/timeline/articles/all" replace />} />
          </Routes>
        </BrowserRouter>
        <AppToaster />
      </SettingsProvider>
    </QueryClientProvider>
  </StrictMode>,
)
preloadLazyComponents()

/* 手機版通知改從上方出現，避免蓋住底部 tab bar */
function AppToaster() {
  const isMobile = useMobile()
  return (
    <Toaster
      position={isMobile ? 'top-center' : 'bottom-right'}
      theme="system"
      richColors
      closeButton={!isMobile}
      mobileOffset={{ top: 'calc(var(--mobile-top-inset) + 8px)' }}
    />
  )
}

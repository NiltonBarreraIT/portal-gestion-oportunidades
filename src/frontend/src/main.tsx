import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AuthenticationProvider } from './auth'
import { initializeAuthentication } from './authConfig'

await initializeAuthentication()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthenticationProvider><App /></AuthenticationProvider>
  </StrictMode>,
)

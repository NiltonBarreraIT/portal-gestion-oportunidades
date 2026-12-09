import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AuthenticationProvider, initializeAuthentication } from './auth.tsx'

await initializeAuthentication()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthenticationProvider><App /></AuthenticationProvider>
  </StrictMode>,
)

/**
 * main.jsx — application bootstrap
 * ----------------------------------
 * React 19 + React Router v7 (browser router so paths are real URLs).
 */

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'

import './index.css'
import App from './App.jsx'

// Support GitHub Pages 404.html SPA redirect (?p=/tour/krishna-mandir&q=...)
if (typeof window !== 'undefined') {
  const params = new URLSearchParams(window.location.search)
  const redirected = params.get('p')
  if (redirected) {
    const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '')
    const extraQ = params.get('q')
    const target = `${base}${redirected.startsWith('/') ? redirected : '/' + redirected}${extraQ ? '?' + extraQ : ''}${window.location.hash}`
    window.history.replaceState(null, '', target)
  }
}

const ROUTER_BASE = (import.meta.env.BASE_URL || '/').replace(/\/$/, '') || '/'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter basename={ROUTER_BASE}>
      <App />
    </BrowserRouter>
  </StrictMode>,
)

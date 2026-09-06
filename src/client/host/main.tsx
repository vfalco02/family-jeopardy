import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Host from './Host.js'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Host />
  </StrictMode>,
)

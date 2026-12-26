import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Buzz from './Buzz.js'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Buzz />
  </StrictMode>,
)

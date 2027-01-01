import '@fontsource-variable/gabarito/index.css'
import './kit/kit.css'
import './app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Support } from './kit/Support.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Support siteName="Half" line="If any of your cuts were perfect, you’ve earned a whole plate. No halves." />
  </StrictMode>,
)

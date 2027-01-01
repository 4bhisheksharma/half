import '@fontsource-variable/gabarito/index.css'
import './kit/kit.css'
import './app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { NotFound } from './kit/NotFound.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NotFound
      siteName="Half"
      headline="Zero percent of a page here"
      note="This route missed every cut. Return to the shapes."
    />
  </StrictMode>,
)

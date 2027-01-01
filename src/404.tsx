import '@fontsource-variable/gabarito/index.css'
import './kit/kit.css'
import './app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { NotFound } from './kit/NotFound.tsx'
import { Zero } from './Lost.tsx'
import './lost.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NotFound
      siteName="Half"
      headline="Half a page would be something"
      note="There’s none of it here. Let’s go back to the shapes."
      act="Put the halves together"
      zero={<Zero />}
    />
  </StrictMode>,
)

import '@fontsource-variable/figtree';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles.css';

// After a tap, the focus moves on without the ring that a keyboard needs. Safari would show it.
addEventListener('pointerdown', () => (document.documentElement.dataset.by = 'hand'), true);
addEventListener('keydown', () => delete document.documentElement.dataset.by, true);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

import { createRoot } from 'react-dom/client';
import { App } from './ui/App.tsx';
import '@fontsource/noto-kufi-arabic/400.css';
import '@fontsource/noto-kufi-arabic/700.css';
import './styles.css';

createRoot(document.getElementById('root')!).render(<App />);

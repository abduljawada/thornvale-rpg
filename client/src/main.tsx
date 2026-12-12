import { createRoot } from 'react-dom/client';
import { App } from './ui/App.tsx';
import { installAudioUnlock } from './audio/index.ts';
import '@fontsource/noto-kufi-arabic/400.css';
import '@fontsource/noto-kufi-arabic/700.css';
import './styles.css';

installAudioUnlock();
createRoot(document.getElementById('root')!).render(<App />);

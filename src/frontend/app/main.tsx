import {createRoot} from 'react-dom/client';
import App from './App';
import {applyTheme,loadTheme} from '../services/theme';
import '../styles/app.css';
applyTheme(loadTheme());
createRoot(document.getElementById('root')!).render(<App/>);

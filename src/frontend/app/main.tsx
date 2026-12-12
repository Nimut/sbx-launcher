import {createRoot} from 'react-dom/client';
import App from './App';
import {loadPreferences,saveViewPreferences} from '../services/sbxApi';
import {applyTheme,systemTheme} from '../services/theme';
import '../styles/app.css';

async function start() {
  const fallbackTheme = systemTheme();
  applyTheme(fallbackTheme);
  const root = createRoot(document.getElementById('root')!);
  try {
    const {view,...settings} = await loadPreferences();
    const theme = view.theme ?? fallbackTheme;
    applyTheme(theme);
    if (!view.theme) await saveViewPreferences({theme});
    root.render(<App settings={settings} initialView={view} initialTheme={theme}/>);
  } catch (error) {
    root.render(<App settings={null} initialView={{}} initialTheme={fallbackTheme}
      preferencesError={error instanceof Error ? error.message : String(error)}/>);
  }
}

void start();

import {createRoot} from 'react-dom/client';
import App from './App';
import {loadPreferences,saveViewPreferences} from '../services/sbxApi';
import {applyTheme,systemTheme} from '../services/theme';
import {failure,type FeedbackError} from '../models/feedback';
import {appError} from '../models/errors';
import '../styles/app.css';

async function start() {
  const fallbackTheme = systemTheme();
  applyTheme(fallbackTheme);
  const root = createRoot(document.getElementById('root')!);
  let preferences:Awaited<ReturnType<typeof loadPreferences>>;
  try {
    preferences = await loadPreferences();
  } catch (error) {
    root.render(<App settings={null} initialView={{}} initialTheme={fallbackTheme}
      preferencesError={appError(error,'PREFERENCES_READ')}/>);
    return;
  }
  const {view,...settings} = preferences;
  const theme = view.theme ?? fallbackTheme;
  applyTheme(theme);
  let initialThemeError:FeedbackError|undefined;
  if (!view.theme) {
    try { await saveViewPreferences({theme}); }
    catch (error) { initialThemeError = failure('theme',error); }
  }
  root.render(<App settings={settings} initialView={view} initialTheme={theme}
    initialThemeError={initialThemeError}/>);
}

void start();

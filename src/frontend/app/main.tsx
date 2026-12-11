import {createRoot} from 'react-dom/client';
import App from './App';
import {readLegacyView,type ViewSettings} from '../models/view';
import {loadPreferences} from '../services/sbxApi';
import {applyTheme,systemTheme} from '../services/theme';
import '../styles/app.css';

async function start() {
  let legacyView:ViewSettings = {};
  try {
    legacyView = readLegacyView(window.localStorage);
  } catch {
    // Accessing localStorage itself can be blocked by the WebView.
  }
  const fallbackTheme = legacyView.theme ?? systemTheme();
  applyTheme(fallbackTheme);
  const root = createRoot(document.getElementById('root')!);
  try {
    const {view,...settings} = await loadPreferences({...legacyView,theme:fallbackTheme});
    const theme = view.theme ?? systemTheme();
    applyTheme(theme);
    root.render(<App settings={settings} initialView={view} initialTheme={theme}/>);
  } catch (error) {
    root.render(<App settings={null} initialView={legacyView} initialTheme={fallbackTheme}
      preferencesError={error instanceof Error ? error.message : String(error)}/>);
  }
}

void start();

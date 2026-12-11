export type Theme = 'light' | 'dark';
export type ColumnSizes = {sidebar:number;details:number;detailsHeight:number};
export type ViewSettings = {theme?:Theme;columns?:ColumnSizes};

export const defaultSizes:ColumnSizes = {sidebar:220,details:320,detailsHeight:280};
export const minimumSizes:ColumnSizes = {sidebar:180,details:240,detailsHeight:160};
export const maximumSize = 10000;

function legacySize(value:unknown, key:keyof ColumnSizes):number {
  return typeof value==='number' && value>=minimumSizes[key] && value<=maximumSize
    ? Math.round(value)
    : defaultSizes[key];
}

export function readLegacyView(storage:Pick<Storage,'getItem'>):ViewSettings {
  const view:ViewSettings = {};
  try {
    const theme = storage.getItem('sbx-launcher.theme');
    if (theme==='light' || theme==='dark') view.theme = theme;
    const columns = JSON.parse(storage.getItem('sbx-launcher.column-widths') ?? 'null');
    if (columns && typeof columns==='object' && !Array.isArray(columns)) {
      view.columns = {
        sidebar:legacySize(columns.sidebar,'sidebar'),
        details:legacySize(columns.details,'details'),
        detailsHeight:legacySize(columns.detailsHeight,'detailsHeight'),
      };
    }
  } catch {
    // Invalid legacy data should not block loading settings.
  }
  return view;
}

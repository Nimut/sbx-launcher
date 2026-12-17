import appConfig from '../../app-config.json' with {type:'json'};

export type Theme = 'light' | 'dark';
export type ColumnSizes = {sidebar:number;details:number;detailsHeight:number};
export type ViewSettings = {theme?:Theme;columns?:ColumnSizes};
export type ViewChanges = {theme?:Theme;columns?:Partial<ColumnSizes>};

export const defaultSizes:ColumnSizes = appConfig.layout.defaultSizes;
export const minimumSizes:ColumnSizes = appConfig.layout.minimumSizes;
export const maximumSize = appConfig.layout.maximumSize;

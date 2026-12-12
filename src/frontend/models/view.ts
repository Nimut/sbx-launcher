export type Theme = 'light' | 'dark';
export type ColumnSizes = {sidebar:number;details:number;detailsHeight:number};
export type ViewSettings = {theme?:Theme;columns?:ColumnSizes};

export const defaultSizes:ColumnSizes = {sidebar:220,details:320,detailsHeight:280};
export const minimumSizes:ColumnSizes = {sidebar:180,details:240,detailsHeight:160};
export const maximumSize = 10000;

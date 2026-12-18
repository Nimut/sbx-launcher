export type SystemInfo = {
  os:string;
  arch:string;
  cpus:number|null;
  tauri:string;
  webview:string|null;
  sbxVersion:string|null;
  sbxPath:string|null;
  settingsPath:string|null;
};

export type LicenseCatalog = {
  packages:{name:string;version:string;license:string;source:string;texts:number[]}[];
  texts:string[];
};

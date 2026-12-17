export const errorCodes = [
  'SBX_UNAVAILABLE','SBX_VERSION_UNSUPPORTED','SBX_VERSION_UNKNOWN','SBX_DAEMON_STOPPED','SBX_DAEMON_STATUS_UNKNOWN',
  'DOCKER_UNAVAILABLE','COMMAND_TIMEOUT','INVALID_RESPONSE','COMMAND_FAILED',
  'PREFERENCES_READ','PREFERENCES_INVALID','PREFERENCES_WRITE','DATA_DIRECTORY_UNAVAILABLE',
  'VALIDATION_FAILED','INVALID_SANDBOX_NAME','INVALID_ACTION','SANDBOX_MISSING',
  'TERMINAL_UNAVAILABLE','TERMINAL_START_FAILED',
  'CLIPBOARD_WRITE_FAILED','WINDOW_THEME_FAILED','WINDOW_SHOW_FAILED','STARTUP_TIMEOUT','GROUP_NAME_CONFLICT','INTERNAL',
] as const;

export type ErrorCode = typeof errorCodes[number];
export type AppError = {code:ErrorCode;message?:string;sbxPath?:string};
const knownCodes=new Set<string>(errorCodes);

export function errorCode(cause:unknown):ErrorCode|undefined {
  if(typeof cause!=='object'||cause===null||!('code' in cause))return;
  if(typeof cause.code==='string'&&knownCodes.has(cause.code))return cause.code as ErrorCode;
}

export function errorDetails(cause:unknown):string {
  if(cause==null)return '';
  if(typeof cause==='string')return cause.trim();
  if(typeof cause==='object'&&'message' in cause&&typeof cause.message==='string')return cause.message;
  if(errorCode(cause))return '';
  try{return JSON.stringify(cause)??String(cause);}
  catch{return String(cause);}
}

export function appError(cause:unknown,fallback:ErrorCode='INTERNAL'):AppError {
  const message=errorDetails(cause);
  const sbxPath=typeof cause==='object'&&cause!==null&&'sbxPath' in cause
    &&typeof cause.sbxPath==='string'&&cause.sbxPath.trim()?cause.sbxPath:undefined;
  return {code:errorCode(cause)??fallback,...(message?{message}:{}),...(sbxPath?{sbxPath}:{})};
}

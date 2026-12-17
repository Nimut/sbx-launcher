import type {AppError} from './errors.ts';
import {isPreferencesReadError} from './feedback.ts';

type InventoryState = {
  inventoryError:AppError|null;
  inventoryLoaded:boolean;
  preferencesError:AppError|null;
  preferencesLoaded:boolean;
};

export type InventoryAvailability = 'available'|'suspended'|'unavailable';

export function inventoryAvailability({
  inventoryError,inventoryLoaded,preferencesError,preferencesLoaded,
}:InventoryState):InventoryAvailability {
  const preferencesUnreadable=isPreferencesReadError(preferencesError);
  if((inventoryError&&!inventoryLoaded)||(preferencesUnreadable&&!preferencesLoaded))return 'unavailable';
  if(inventoryError||preferencesUnreadable)return 'suspended';
  return 'available';
}

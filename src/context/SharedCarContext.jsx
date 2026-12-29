import { createContext, useContext } from 'react';

export const SharedCarContext = createContext(null);

export function useSharedCar() {
  const ctx = useContext(SharedCarContext);
  if (!ctx) {
    throw new Error('useSharedCar must be used inside SharedCarContext.Provider');
  }
  return ctx;
}

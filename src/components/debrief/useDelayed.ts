import { useEffect, useState } from 'react';

/** True only once `flag` has stayed true for `ms`, so fast local reads never flash a loader. */
export function useDelayed(flag: boolean, ms = 100): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!flag) {
      setShown(false);
      return;
    }
    const timer = setTimeout(() => setShown(true), ms);
    return () => clearTimeout(timer);
  }, [flag, ms]);
  return shown;
}

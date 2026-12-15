import { useEffect, useState } from "react";

/** The value, once it has stopped changing for `delay` ms: a search box asks the API once per pause, not per key. */
export function useDebounced<T>(value: T, delay = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return settled;
}

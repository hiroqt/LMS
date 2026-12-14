import { useState } from "react";
import { useSearchParams } from "react-router";
import { useDebounced } from "./useDebounced";

/**
 * Search text, a status filter and the page of one directory. The search starts from `?q=` (the
 * top-bar search links here with it), is sent to the API once typing pauses, and every change of
 * search or filter goes back to page one.
 */
export function useListState(initialStatus = "") {
  const [params] = useSearchParams();
  const [query, setQueryText] = useState(() => params.get("q") ?? "");
  const [status, setStatusValue] = useState(initialStatus);
  const [page, setPage] = useState(1);
  const search = useDebounced(query.trim());
  // The page that was asked for with an older search is page one of the new one.
  const [searched, setSearched] = useState(search);
  if (searched !== search) {
    setSearched(search);
    setPage(1);
  }
  return {
    query,
    search,
    status,
    page,
    setPage,
    setQuery: (value: string) => setQueryText(value),
    setStatus: (value: string) => {
      setStatusValue(value);
      setPage(1);
    },
    clear: () => {
      setQueryText("");
      setStatusValue(initialStatus);
      setPage(1);
    },
  };
}

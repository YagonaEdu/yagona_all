import { useCallback, useEffect, useRef, useState } from "react";
import { api, unwrapList } from "../api";

// Loads one GET endpoint for an owner screen.
// Returns { data, loading, refreshing, error, refresh, retry }; `list: true`
// unwraps a paginated { results } body into an array.
export function useQuery(path, { list = false } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: true, refreshing: false });
  const latest = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(
    async (mode) => {
      if (!path) return;
      const id = ++latest.current;
      setState((prev) => ({
        ...prev,
        error: null,
        loading: mode === "initial" ? true : prev.loading,
        refreshing: mode === "refresh",
      }));
      try {
        const body = await api.get(path);
        if (!mounted.current || id !== latest.current) return;
        setState({ data: list ? unwrapList(body) : body, error: null, loading: false, refreshing: false });
      } catch (error) {
        if (!mounted.current || id !== latest.current) return;
        setState((prev) => ({ ...prev, error, loading: false, refreshing: false }));
      }
    },
    [path, list],
  );

  useEffect(() => {
    load("initial");
  }, [load]);

  const refresh = useCallback(() => load("refresh"), [load]);
  const retry = useCallback(() => load("initial"), [load]);
  return { ...state, refresh, retry };
}

// Several queries behave as one: loading until all have data, the first error wins.
export function combine(...queries) {
  const missing = queries.some((q) => q.data == null);
  return {
    loading: missing && queries.some((q) => q.loading),
    refreshing: queries.some((q) => q.refreshing),
    error: missing ? queries.find((q) => q.error)?.error || null : null,
    refresh: () => Promise.all(queries.map((q) => q.refresh())),
    retry: () => Promise.all(queries.map((q) => q.retry())),
  };
}

// Lists are small for one centre; ask for one large page instead of paginating.
export function listPath(route, params = {}) {
  // Built by hand: React Native's URLSearchParams is incomplete.
  const query = Object.entries({ page_size: "200", ...params })
    .filter(([, value]) => value != null && value !== "")
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  return `${route}?${query}`;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { currentMembership } from "../api";
import { loadSession } from "../session";
import { buildTeacherView, loadTeacher } from "./data";

const TeacherContext = createContext(null);

export function TeacherProvider({ children }) {
  const [raw, setRaw] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [session, setSession] = useState(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [data, stored] = await Promise.all([loadTeacher(), loadSession()]);
      setRaw(data);
      setSession(stored);
      setError(null);
    } catch (e) {
      setError(e?.message || "network");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  const value = useMemo(() => {
    const view = raw ? buildTeacherView(raw) : null;
    return {
      loading,
      refreshing,
      error,
      view,
      memberships: session?.memberships || [],
      center: currentMembership(session),
      refresh: () => load(true),
      retry: () => load(false),
    };
  }, [raw, loading, refreshing, error, session, load]);

  return <TeacherContext.Provider value={value}>{children}</TeacherContext.Provider>;
}

export function useTeacher() {
  const ctx = useContext(TeacherContext);
  if (!ctx) throw new Error("useTeacher must be used within TeacherProvider");
  return ctx;
}

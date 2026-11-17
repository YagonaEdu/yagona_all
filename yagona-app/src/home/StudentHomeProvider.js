import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ApiError, switchTenant } from "../api";
import { useSession } from "../navigation/session";
import { loadStudentHome } from "./loadStudentHome";

const StudentHomeContext = createContext(null);

export function StudentHomeProvider({ children }) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [fatal, setFatal] = useState(null);
  const [view, setView] = useState(null);
  const [sources, setSources] = useState(null);
  const [tenantId, setTenantId] = useState(null);
  const [memberships, setMemberships] = useState([]);
  const { onSessionChange } = useSession();

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const result = await loadStudentHome();
      setView(result.view);
      setSources(result.sources);
      setTenantId(result.tenantId || null);
      setMemberships(result.memberships || []);
      setFatal(null);
    } catch (error) {
      const message = error instanceof ApiError || error?.message ? error.message : "network";
      setFatal(message);
    } finally {
      setLoading(false);
      setRefreshing(false);
      setSwitching(false);
    }
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  const switchCenter = useCallback(
    async (nextId) => {
      if (!nextId || nextId === tenantId || switching) return;
      setSwitching(true);
      setLoading(true);
      setView(null);
      setSources(null);
      try {
        const membership = await switchTenant(nextId);
        if (membership?.role === "teacher") {
          // In that center this account is a teacher: open the teacher cabinet.
          await onSessionChange?.();
          return;
        }
        setTenantId(nextId);
        await load(false);
      } catch (error) {
        setSwitching(false);
        setLoading(false);
        setFatal(error?.message || "network");
      }
    },
    [load, switching, tenantId, onSessionChange],
  );

  const currentCenter = useMemo(
    () => memberships.find((item) => item.tenant_id === tenantId) || memberships[0] || null,
    [memberships, tenantId],
  );

  const value = useMemo(
    () => ({
      loading,
      refreshing,
      switching,
      fatal,
      view,
      sources,
      tenantId,
      memberships,
      currentCenter,
      refresh: () => load(true),
      retry: () => load(false),
      switchCenter,
    }),
    [
      loading,
      refreshing,
      switching,
      fatal,
      view,
      sources,
      tenantId,
      memberships,
      currentCenter,
      load,
      switchCenter,
    ],
  );

  return <StudentHomeContext.Provider value={value}>{children}</StudentHomeContext.Provider>;
}

export function useStudentHome() {
  const ctx = useContext(StudentHomeContext);
  if (!ctx) throw new Error("useStudentHome must be used within StudentHomeProvider");
  return ctx;
}

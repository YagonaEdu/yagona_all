import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ApiError, switchTenant } from "../api";
import { useSession } from "../navigation/session";
import { loadSession } from "../session";
import { loadHomeCache, saveHomeCache } from "./homeCache";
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

  // mode: "first" shows the loading screen, "refresh" the pull-to-refresh
  // spinner, "silent" nothing (a saved copy is already on screen).
  const load = useCallback(async (mode = "first") => {
    if (mode === "refresh") setRefreshing(true);
    else if (mode === "first") setLoading(true);
    try {
      const result = await loadStudentHome();
      setView(result.view);
      setSources(result.sources);
      setTenantId(result.tenantId || null);
      setMemberships(result.memberships || []);
      setFatal(null);
      saveHomeCache(result);
    } catch (error) {
      // A failed background refresh keeps the saved copy on screen.
      if (mode !== "silent") {
        const message = error instanceof ApiError || error?.message ? error.message : "network";
        setFatal(message);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
      setSwitching(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Show the last good data at once, then bring it up to date.
      const cached = await loadHomeCache(await loadSession());
      if (cancelled) return;
      if (cached) {
        setView(cached.view);
        setSources(cached.sources);
        setTenantId(cached.tenantId || null);
        setMemberships(cached.memberships || []);
        setLoading(false);
        load("silent");
      } else {
        load("first");
      }
    })();
    return () => {
      cancelled = true;
    };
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
        await load("first");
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
      refresh: () => load("refresh"),
      retry: () => load("first"),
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

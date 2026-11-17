import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { currentMembership, switchTenant } from "../api";
import { useSession } from "../navigation/session";

const OwnerContext = createContext(null);

// The owner's cabinet for one centre. RootNavigator remounts it (by key)
// whenever the active centre changes, so every screen starts from fresh data.
export function OwnerProvider({ children }) {
  const { session, reloadSession } = useSession();
  const [switching, setSwitching] = useState(false);
  const memberships = session?.memberships || [];
  const membership = currentMembership(session);

  const switchMembership = useCallback(
    async (tenantId) => {
      if (!tenantId || tenantId === membership?.tenant_id) return;
      setSwitching(true);
      try {
        await switchTenant(tenantId);
        await reloadSession();
      } finally {
        setSwitching(false);
      }
    },
    [membership?.tenant_id, reloadSession],
  );

  const value = useMemo(
    () => ({
      user: session?.user || null,
      demo: Boolean(session?.demo),
      memberships,
      membership,
      tenantId: membership?.tenant_id || null,
      switching,
      switchMembership,
    }),
    [session, memberships, membership, switching, switchMembership],
  );

  return <OwnerContext.Provider value={value}>{children}</OwnerContext.Provider>;
}

export function useOwner() {
  const ctx = useContext(OwnerContext);
  if (!ctx) throw new Error("useOwner must be used within OwnerProvider");
  return ctx;
}

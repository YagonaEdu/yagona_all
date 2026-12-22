/** Sign-in protection of the platform admin's own account (backend users/security_views.py). */
import { api } from "@/services/api/client";

const own = { tenant: false };

export const getTwoFactor = () => api.get("/auth/2fa", own);
export const setupTwoFactor = (password) => api.post("/auth/2fa/setup", { password }, own);
export const confirmTwoFactor = (code) => api.post("/auth/2fa/confirm", { code }, own);
export const renewRecoveryCodes = (password, code) =>
  api.post("/auth/2fa/recovery", { password, code }, own);
export const disableTwoFactor = (password, code) =>
  api.post("/auth/2fa/disable", { password, code }, own);
export const signOutOthers = () => api.post("/auth/logout-others", {}, own);
export const changePassword = (current_password, new_password) =>
  api.post("/me/password", { current_password, new_password }, own);

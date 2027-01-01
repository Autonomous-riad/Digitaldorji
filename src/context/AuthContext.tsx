import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { UserProfile, UserRole } from '../types/auth';
import { authApi, customerApi, LoginExtraPayload, AUTH_SESSION_EXPIRED_EVENT } from '../services/api';
import { isDeliveryStaffUser } from '../utils/permissions';

interface AuthContextType {
  user: UserProfile | null;
  token: string | null;
  role: UserRole;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isStaff: boolean;
  isDeliveryStaff: boolean;
  isStaffOrAdmin: boolean;
  isCustomer: boolean;
  isLoggedInCustomer: boolean;
  isLoading: boolean;
  sessionExpiredReason: string | null;
  clearSessionExpiredReason: () => void;
  login: (identifier: string, password: string, extra?: LoginExtraPayload) => Promise<UserProfile>;
  adminLogin: (email: string, password: string, extra?: LoginExtraPayload) => Promise<UserProfile>;
  staffLogin: (email: string, password: string, extra?: LoginExtraPayload) => Promise<UserProfile>;
  completeMfaLogin: (mfaChallengeToken: string, code: string) => Promise<UserProfile>;
  register: (data: { name: string; email: string; password: string; phone?: string; address?: string; city?: string; gender?: string }) => Promise<UserProfile>;
  updateProfile: (data: { name?: string; phone?: string; email?: string; address?: string; city?: string }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  verifyAdminSession: () => Promise<boolean>;
  verifyStaffSession: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [sessionExpiredReason, setSessionExpiredReason] = useState<string | null>(null);

  const refreshUser = async () => {
    const attemptFetch = async () => {
      const res = await authApi.getMe();
      setUser(res.user);
      setSessionExpiredReason(null);
    };

    try {
      await attemptFetch();
    } catch (err: any) {
      const status = Number(err?.status || 0);
      const code = String(err?.code || '');
      const isAuthFailure = status === 401 || code === 'ACCOUNT_DEACTIVATED';
      if (isAuthFailure) {
        setUser(null);
        if (code === 'IDLE_TIMEOUT' || code === 'ABSOLUTE_TIMEOUT') {
          setSessionExpiredReason(code);
        }
      } else {
        // Transient network/5xx/504 timeout: retry once after short backoff and NEVER drop an active user
        try {
          await new Promise((resolve) => setTimeout(resolve, 1200));
          await attemptFetch();
        } catch (retryErr: any) {
          const retryStatus = Number(retryErr?.status || 0);
          const retryCode = String(retryErr?.code || '');
          if (retryStatus === 401 || retryCode === 'ACCOUNT_DEACTIVATED') {
            setUser(null);
          }
        }
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();

    const handleSessionExpired = (ev: Event) => {
      const reason = (ev as CustomEvent)?.detail?.reason || 'SESSION_EXPIRED';
      setUser(null);
      setIsLoading(false);
      if (reason === 'IDLE_TIMEOUT' || reason === 'ABSOLUTE_TIMEOUT') {
        setSessionExpiredReason(reason);
      }
    };

    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () => {
      window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, handleSessionExpired);
    };
  }, []);

  const login = async (identifier: string, password: string, extra?: LoginExtraPayload): Promise<UserProfile> => {
    setIsLoading(true);
    try {
      const res = await authApi.login(identifier, password, extra);
      setUser(res.user);
      setSessionExpiredReason(null);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const adminLogin = async (email: string, password: string, extra?: LoginExtraPayload): Promise<UserProfile> => {
    setIsLoading(true);
    try {
      const res = await authApi.adminLogin(email, password, extra);
      if (res.mfaRequired && res.mfaChallengeToken) {
        const mfaErr = new Error(res.message || 'Multi-factor verification required.') as any;
        mfaErr.code = 'MFA_REQUIRED';
        mfaErr.mfaRequired = true;
        mfaErr.mfaChallengeToken = res.mfaChallengeToken;
        throw mfaErr;
      }
      if (!res.user) {
        throw new Error('Authentication failed.');
      }
      setUser(res.user);
      setSessionExpiredReason(null);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const staffLogin = async (email: string, password: string, extra?: LoginExtraPayload): Promise<UserProfile> => {
    setIsLoading(true);
    try {
      const res = await authApi.staffLogin(email, password, extra);
      if (res.mfaRequired && res.mfaChallengeToken) {
        const mfaErr = new Error(res.message || 'Multi-factor verification required.') as any;
        mfaErr.code = 'MFA_REQUIRED';
        mfaErr.mfaRequired = true;
        mfaErr.mfaChallengeToken = res.mfaChallengeToken;
        throw mfaErr;
      }
      if (!res.user) {
        throw new Error('Authentication failed.');
      }
      setUser(res.user);
      setSessionExpiredReason(null);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const completeMfaLogin = async (mfaChallengeToken: string, code: string): Promise<UserProfile> => {
    setIsLoading(true);
    try {
      const res = await authApi.verifyMfaLogin(mfaChallengeToken, code);
      setUser(res.user);
      setSessionExpiredReason(null);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (data: { name: string; email: string; password: string; phone?: string; address?: string; city?: string; gender?: string }): Promise<UserProfile> => {
    setIsLoading(true);
    try {
      const res = await authApi.register(data);
      setUser(res.user);
      setSessionExpiredReason(null);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const updateProfile = async (data: { name?: string; phone?: string; email?: string; address?: string; city?: string }) => {
    if (!user) return;
    if (user.role === 'customer') {
      const res = await customerApi.updateProfile(data);
      if (res.profile) {
        setUser(res.profile);
        return;
      }
    } else {
      const res = await authApi.updateProfile(data);
      if (res.user || res.profile) {
        setUser(res.user || res.profile);
        return;
      }
    }
    const updated = {
      ...user,
      ...data,
    };
    setUser(updated);
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      // ignore
    } finally {
      setUser(null);
      setSessionExpiredReason(null);
      if (typeof document !== 'undefined') {
        document.title = 'Digital Dorji — Bespoke Tailoring & Ready-Made Atelier';
      }
    }
  };

  const verifyAdminSession = async (): Promise<boolean> => {
    try {
      const res = await authApi.verifyAdmin();
      return !!res.authorized;
    } catch {
      return false;
    }
  };

  const verifyStaffSession = async (): Promise<boolean> => {
    try {
      const res = await authApi.verifyStaff();
      return !!res.authorized;
    } catch {
      return false;
    }
  };

  const role: UserRole = user?.role || 'customer';
  const isAuthenticated = !!user;
  const isAdmin = user?.role === 'admin';
  const isStaff = user?.role === 'staff';
  const isDeliveryStaff = isDeliveryStaffUser(user);
  const isStaffOrAdmin = isAdmin || isStaff;
  const isLoggedInCustomer = isAuthenticated && user?.role === 'customer';
  const isCustomer = user?.role === 'customer' || !user;

  return (
    <AuthContext.Provider
      value={{
        user,
        token: isAuthenticated ? 'httponly-cookie' : null,
        role,
        isAuthenticated,
        isAdmin,
        isStaff,
        isDeliveryStaff,
        isStaffOrAdmin,
        isCustomer,
        isLoggedInCustomer,
        isLoading,
        sessionExpiredReason,
        clearSessionExpiredReason: () => setSessionExpiredReason(null),
        login,
        adminLogin,
        staffLogin,
        completeMfaLogin,
        register,
        updateProfile,
        logout,
        refreshUser,
        verifyAdminSession,
        verifyStaffSession
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

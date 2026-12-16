import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { UserProfile, UserRole } from '../types/auth';
import { authApi, customerApi, getStoredToken, setStoredToken, AUTH_SESSION_EXPIRED_EVENT } from '../services/api';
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
  login: (email: string, password: string) => Promise<UserProfile>;
  adminLogin: (email: string, password: string) => Promise<UserProfile>;
  staffLogin: (email: string, password: string) => Promise<UserProfile>;
  sendPhoneOtp: (phone: string) => Promise<{ success: boolean; message?: string }>;
  verifyPhoneOtp: (phone: string, token: string, name?: string) => Promise<UserProfile>;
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
  const [token, setToken] = useState<string | null>(getStoredToken());
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshUser = async () => {
    const currentToken = getStoredToken();
    if (!currentToken) {
      setUser(null);
      setIsLoading(false);
      return;
    }

    try {
      const res = await authApi.getMe();
      setUser(res.user);
      setToken(currentToken);
    } catch {
      setStoredToken(null);
      setToken(null);
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();

    const handleSessionExpired = () => {
      setToken(null);
      setUser(null);
      setIsLoading(false);
    };

    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === 'digitaldorji_auth_token_v2') {
        if (!event.newValue) {
          handleSessionExpired();
        } else {
          refreshUser();
        }
      }
    };

    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, handleSessionExpired);
    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, handleSessionExpired);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const sendPhoneOtp = async (phone: string): Promise<{ success: boolean; message?: string }> => {
    const res = await authApi.sendPhoneOtp(phone);
    return { success: !!res.success, message: res.message };
  };

  const verifyPhoneOtp = async (phone: string, otpToken: string, customerName?: string): Promise<UserProfile> => {
    setIsLoading(true);
    try {
      const res = await authApi.verifyPhoneOtp(phone, otpToken, customerName);
      setStoredToken(res.token);
      setToken(res.token);
      setUser(res.user);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const login = async (email: string, password: string): Promise<UserProfile> => {
    setIsLoading(true);
    try {
      const res = await authApi.login(email, password);
      setStoredToken(res.token);
      setToken(res.token);
      setUser(res.user);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const adminLogin = async (email: string, password: string): Promise<UserProfile> => {
    setIsLoading(true);
    try {
      const res = await authApi.adminLogin(email, password);
      setStoredToken(res.token);
      setToken(res.token);
      setUser(res.user);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const staffLogin = async (email: string, password: string): Promise<UserProfile> => {
    setIsLoading(true);
    try {
      const res = await authApi.staffLogin(email, password);
      setStoredToken(res.token);
      setToken(res.token);
      setUser(res.user);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (data: { name: string; email: string; password: string; phone?: string; address?: string; city?: string; gender?: string }): Promise<UserProfile> => {
    setIsLoading(true);
    try {
      const res = await authApi.register(data);
      setStoredToken(res.token);
      setToken(res.token);
      setUser(res.user);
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
      setStoredToken(null);
      setToken(null);
      setUser(null);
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
        token,
        role,
        isAuthenticated,
        isAdmin,
        isStaff,
        isDeliveryStaff,
        isStaffOrAdmin,
        isCustomer,
        isLoggedInCustomer,
        isLoading,
        login,
        adminLogin,
        staffLogin,
        sendPhoneOtp,
        verifyPhoneOtp,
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

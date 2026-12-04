import { createContext, useContext, useState, useEffect } from 'react';
import api from '../utils/api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check if user is logged in
    const token = localStorage.getItem('token');
    const savedUser = localStorage.getItem('user');

    if (token && savedUser) {
      setUser(JSON.parse(savedUser));
      // roles and access can be changed by the admin after login: pick up the current ones
      api
        .get('/auth/me')
        .then((res) => {
          const m = res.data?.data;
          if (!m) return;
          setUser((prev) => {
            if (!prev) return prev;
            const next = { ...prev, role: m.role, access: m.access || [], labs: m.labs || [], responsibilities: m.responsibilities || [], fullName: m.fullName, designation: m.designation };
            localStorage.setItem('user', JSON.stringify(next));
            return next;
          });
        })
        .catch(() => {});
    }
    setLoading(false);
  }, []);

  const login = async (facultyId, password, newPassword = null) => {
    try {
      const response = await api.post('/auth/login', {
        facultyId,
        password,
        newPassword,
      });
      const { token, user, isFirstLogin } = response.data;

      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      setUser(user);

      return { success: true, isFirstLogin };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Login failed',
      };
    }
  };

  const register = async (email, password, fullName) => {
    try {
      const response = await api.post('/auth/register', {
        email,
        password,
        fullName,
      });
      const { token, user } = response.data;

      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      setUser(user);

      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Registration failed',
      };
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  };

  const updateProfile = async (profileData) => {
    try {
      const response = await api.put('/auth/profile', profileData);
      const updatedUser = { ...user, ...response.data.data };
      
      localStorage.setItem('user', JSON.stringify(updatedUser));
      setUser(updatedUser);

      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Profile update failed',
      };
    }
  };

  const value = {
    user,
    loading,
    login,
    register,
    logout,
    updateProfile,
    isAuthenticated: !!user,
    isAdmin: user?.role === 'admin',
    isStaff: user?.role === 'staff', // office staff / lab operator: download-only account
    // may this person manage an area (timetable | allocations | users)? admin can manage all
    can: (area) => user?.role === 'admin' || (user?.access || []).includes(area),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

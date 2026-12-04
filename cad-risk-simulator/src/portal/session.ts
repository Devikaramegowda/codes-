import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { api, tokenStore, setUnauthorizedHandler, type Role, type User } from './api';

interface SessionState {
  user: User | null;
  ready: boolean;
  login: (email: string, password: string, role: Role) => Promise<User>;
  register: (data: Record<string, unknown>) => Promise<User>;
  logout: () => void;
  restore: () => Promise<void>;
  setUser: (u: User) => void;
}

export const useSession = create<SessionState>((set) => ({
  user: null,
  ready: false,
  async login(email, password, role) {
    const r = await api<{ token: string; user: User }>('/auth/login', { body: { email, password, role } });
    tokenStore.set(r.token);
    set({ user: r.user });
    return r.user;
  },
  async register(data) {
    const r = await api<{ token: string; user: User }>('/auth/register', { body: data });
    tokenStore.set(r.token);
    set({ user: r.user });
    return r.user;
  },
  logout() {
    tokenStore.set(null);
    set({ user: null });
    navigate('/');
  },
  async restore() {
    if (!tokenStore.get()) return set({ ready: true });
    try {
      const r = await api<{ user: User }>('/auth/me');
      set({ user: r.user, ready: true });
    } catch {
      tokenStore.set(null);
      set({ user: null, ready: true });
    }
  },
  setUser(u) {
    set({ user: u });
  },
}));

setUnauthorizedHandler(() => {
  tokenStore.set(null);
  useSession.setState({ user: null });
});

// ── tiny hash router ───────────────────────────────────────────────────────
export function currentPath() {
  const h = window.location.hash.replace(/^#/, '');
  return h.startsWith('/') ? h : '/';
}

export function navigate(path: string) {
  if (currentPath() !== path) window.location.hash = path;
}

export function useRoute() {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const on = () => setPath(currentPath());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return path;
}

export const homeFor = (role: Role) => (role === 'admin' ? '/admin' : role === 'doctor' ? '/doctor' : '/patient');

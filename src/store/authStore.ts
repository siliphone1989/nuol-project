import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { AuthUser, AuthSession } from '@/types'

interface AuthState {
  session: AuthSession | null
  setSession: (session: AuthSession) => void
  clearSession: () => void
  isAdmin: () => boolean
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      session: null,
      setSession: (session) => set({ session }),
      clearSession: () => set({ session: null }),
      isAdmin: () => get().session?.user.role === 'admin',
    }),
    { name: 'nuol-cloud-auth' },
  ),
)

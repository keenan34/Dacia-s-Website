import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";

export interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  isAdmin: boolean;
  isApproved: boolean;
  isLoading: boolean;
  isConfigured: boolean;
  refreshProfile: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (input: {
    email: string;
    password: string;
    username: string;
  }) => Promise<{
    error: string | null;
    needsEmailConfirmation: boolean;
    userId: string | null;
  }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchProfile(userId: string): Promise<Profile | null> {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select(
      "id, username, display_name, avatar_url, bio, custom_title, socials, role, approved, created_at",
    )
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data as Profile | null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoading, setSessionLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!supabase) {
      setSessionLoading(false);
      return;
    }

    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setSessionLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        queryClient.removeQueries({ queryKey: ["profile"] });
        queryClient.removeQueries({ queryKey: ["admin", "profiles"] });
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [queryClient]);

  const user = session?.user ?? null;

  const {
    data: profile = null,
    isLoading: profileLoading,
    refetch,
  } = useQuery({
    queryKey: ["profile", user?.id],
    queryFn: () => fetchProfile(user!.id),
    enabled: Boolean(user && supabase),
  });

  async function refreshProfile() {
    if (!user) return;
    await refetch();
  }

  async function signIn(email: string, password: string) {
    if (!supabase) {
      return { error: "Supabase is not configured in .env yet" };
    }

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    return { error: error ? error.message : null };
  }

  async function signUp(input: {
    email: string;
    password: string;
    username: string;
  }) {
    if (!supabase) {
      return {
        error: "Supabase is not configured in .env yet",
        needsEmailConfirmation: false,
        userId: null,
      };
    }

    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: {
          username: input.username,
          display_name: input.username,
        },
      },
    });

    if (error) {
      return {
        error: error.message,
        needsEmailConfirmation: false,
        userId: null,
      };
    }

    return {
      error: null,
      needsEmailConfirmation: Boolean(data.user && !data.session),
      userId: data.user?.id ?? null,
    };
  }

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
  }

  const isAdmin = profile?.role === "admin";
  const isApproved = Boolean(profile?.approved || isAdmin);

  const value: AuthContextValue = {
    session,
    user,
    profile,
    isAdmin,
    isApproved,
    isLoading: sessionLoading || (Boolean(user) && profileLoading),
    isConfigured: isSupabaseConfigured,
    refreshProfile,
    signIn,
    signUp,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}

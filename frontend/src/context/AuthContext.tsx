import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import api, { AUTH_TOKEN_KEY } from "../services/api";
import {
  AuthContext,
  type AuthContextValue,
  type LoginCredentials,
  type TokenResponse,
  type User,
} from "./auth-context";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(
    () => Boolean(window.localStorage.getItem(AUTH_TOKEN_KEY)),
  );

  useEffect(() => {
    const token = window.localStorage.getItem(AUTH_TOKEN_KEY);

    if (!token) {
      return;
    }

    let isMounted = true;

    api
      .get<User>("/auth/me")
      .then((response) => {
        if (isMounted) setUser(response.data);
      })
      .catch(() => {
        window.localStorage.removeItem(AUTH_TOKEN_KEY);
        if (isMounted) setUser(null);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const login = useCallback(async (credentials: LoginCredentials) => {
    const response = await api.post<TokenResponse>("/auth/login", credentials);
    window.localStorage.setItem(AUTH_TOKEN_KEY, response.data.access_token);

    try {
      const userResponse = await api.get<User>("/auth/me");
      setUser(userResponse.data);
    } catch (error) {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
      setUser(null);
      throw error;
    }
  }, []);

  const logout = useCallback(() => {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, isLoading, login, logout }),
    [user, isLoading, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

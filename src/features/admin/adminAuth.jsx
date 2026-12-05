import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getSupabaseClient } from "../../lib/supabaseClient";
import { AdminAuthContext } from "./adminAuthContext";

const initialAccess = {
  status: "loading",
  user: null,
  profile: null,
  permissions: [],
  error: null,
};

function getErrorMessage(error) {
  return error instanceof Error ? error.message : "An unexpected error occurred.";
}

export default function AdminAuthProvider({ children }) {
  const [clientState] = useState(() => {
    try {
      return { client: getSupabaseClient(), error: null };
    } catch (error) {
      return { client: null, error: getErrorMessage(error) };
    }
  });
  const [access, setAccess] = useState(() =>
    clientState.error
      ? { ...initialAccess, status: "error", error: clientState.error }
      : initialAccess,
  );
  const activeUserRef = useRef(null);
  const requestId = useRef(0);
  const checkUserRef = useRef(null);
  const retryRef = useRef(null);

  useEffect(() => {
    activeUserRef.current = access.user;
  }, [access.user]);

  useEffect(() => {
    let active = true;
    const client = clientState.client;
    if (!client) return undefined;

    async function checkUser(user, request) {
      try {
        const { data: profile, error: profileError } = await client
          .from("admin_profiles")
          .select("user_id, role, is_active, display_name")
          .eq("user_id", user.id)
          .maybeSingle();

        if (profileError) throw profileError;
        if (!profile || !profile.is_active) {
          if (active && request === requestId.current) {
            setAccess({
              status: "denied",
              user,
              profile: null,
              permissions: [],
              error: null,
            });
          }
          return;
        }

        const { data: permissions, error: permissionsError } = await client
          .from("admin_permissions")
          .select("section, action")
          .eq("user_id", user.id);

        if (permissionsError) throw permissionsError;
        if (active && request === requestId.current) {
          setAccess({
            status: "authenticated",
            user,
            profile,
            permissions,
            error: null,
          });
        }
      } catch (error) {
        if (active && request === requestId.current) {
          setAccess({
            status: "error",
            user,
            profile: null,
            permissions: [],
            error: getErrorMessage(error),
          });
        }
      }
    }

    function processSession(session) {
      const request = ++requestId.current;
      const user = session?.user || null;
      if (!user) {
        setAccess({
          status: "anonymous",
          user: null,
          profile: null,
          permissions: [],
          error: null,
        });
        return;
      }

      setAccess({
        status: "loading",
        user,
        profile: null,
        permissions: [],
        error: null,
      });
      window.setTimeout(() => {
        if (active) void checkUser(user, request);
      }, 0);
    }

    checkUserRef.current = (user) => {
      const request = ++requestId.current;
      setAccess({
        status: "loading",
        user,
        profile: null,
        permissions: [],
        error: null,
      });
      return checkUser(user, request);
    };

    const subscription = client.auth.onAuthStateChange((_event, session) => {
      processSession(session);
    }).data.subscription;

    retryRef.current = async () => {
      if (activeUserRef.current) {
        return checkUserRef.current?.(activeUserRef.current);
      }

      try {
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        processSession(data.session);
      } catch (error) {
        setAccess({
          ...initialAccess,
          status: "error",
          error: getErrorMessage(error),
        });
      }
    };

    const initialRequest = requestId.current;
    void client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active || initialRequest !== requestId.current) return;
        if (error) throw error;
        processSession(data.session);
      })
      .catch((error) => {
        if (active && initialRequest === requestId.current) {
          setAccess({
            ...initialAccess,
            status: "error",
            error: getErrorMessage(error),
          });
        }
      });

    return () => {
      active = false;
      requestId.current += 1;
      subscription.unsubscribe();
      checkUserRef.current = null;
      retryRef.current = null;
    };
  }, [clientState]);

  const signIn = useCallback(async (email, password) => {
    const { data, error } = await getSupabaseClient().auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
    if (!data.user) throw new Error("Supabase did not return an authenticated user.");
    await checkUserRef.current?.(data.user);
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await getSupabaseClient().auth.signOut();
    if (error) throw error;
  }, []);

  const retryAccess = useCallback(async () => {
    if (retryRef.current) {
      await retryRef.current();
      return;
    }

    try {
      const { data, error } = await getSupabaseClient().auth.getSession();
      if (error) throw error;
      if (data.session?.user) {
        await checkUserRef.current?.(data.session.user);
      } else {
        setAccess({
          status: "anonymous",
          user: null,
          profile: null,
          permissions: [],
          error: null,
        });
      }
    } catch (error) {
      setAccess({
        ...initialAccess,
        status: "error",
        error: getErrorMessage(error),
      });
    }
  }, []);

  const value = useMemo(
    () => ({ ...access, signIn, signOut, retryAccess }),
    [access, retryAccess, signIn, signOut],
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

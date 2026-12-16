"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

type ApiState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; data: T };

export function useApi<T>(url: string) {
  const [state, setState] = useState<ApiState<T>>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    api
      .get<T>(url)
      .then((data) => {
        if (!cancelled) setState({ status: "done", data });
      })
      .catch((e) => {
        if (!cancelled)
          setState({
            status: "error",
            message: e instanceof Error ? e.message : "Something went wrong.",
          });
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  const refetch = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const data = await api.get<T>(url);
      setState({ status: "done", data });
    } catch (e) {
      setState({
        status: "error",
        message: e instanceof Error ? e.message : "Something went wrong.",
      });
    }
  }, [url]);

  return {
    data: state.status === "done" ? state.data : null,
    error: state.status === "error" ? state.message : null,
    loading: state.status === "loading",
    refetch,
  };
}

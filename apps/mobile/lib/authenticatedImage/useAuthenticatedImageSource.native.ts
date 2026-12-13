import { useEffect, useState } from "react";
import { clerkSessionToken } from "@mobile/lib/api";
import type { ImageSource } from "expo-image";
import type { UseAuthenticatedImageSource } from "./types";

export const useAuthenticatedImageSource: UseAuthenticatedImageSource = (
  uri,
) => {
  const [source, setSource] = useState<ImageSource | null>(null);
  const [prevUri, setPrevUri] = useState(uri);
  if (prevUri !== uri) {
    setPrevUri(uri);
    setSource(null);
  }

  useEffect(() => {
    if (!uri) return;
    let cancelled = false;
    void clerkSessionToken().then((token) => {
      if (cancelled) return;
      setSource(
        token ? { uri, headers: { Authorization: `Bearer ${token}` } } : null,
      );
    });
    return () => {
      cancelled = true;
    };
  }, [uri]);

  return source;
};

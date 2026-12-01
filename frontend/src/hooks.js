import { useEffect, useState } from "react";
import { api } from "./api";

export function useResource(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api(path, { signal: controller.signal }).then((result) => {
      setData(result);
      setError("");
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [path, revision]);

  return { data, error, reload: () => setRevision((current) => current + 1) };
}

export function useAction() {
  const [busy, setBusy] = useState(false);

  function notify(type, message) {
    window.dispatchEvent(new CustomEvent("action-toast", { detail: { type, message } }));
  }

  async function run(callback, success = "Changes saved.") {
    setBusy(true);
    try {
      await callback();
      notify("success", success);
    } catch (failure) {
      notify("error", failure.message || "The action could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return { run, busy };
}

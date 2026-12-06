"use client";

import { useEffect, useState } from "react";
import { programmePrompt, type Programme } from "./programme";

type LoadState<T> =
  | { status: "loading" | "error" | "missing" }
  | { status: "ready"; data: T };

export function useProgrammes<T>(url: string, read: (payload: unknown) => T) {
  const [request, setRequest] = useState(0);
  const [state, setState] = useState<LoadState<T>>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      try {
        const response = await fetch(url, { signal, cache: "no-store" });
        if (signal.aborted) return;
        if (response.status === 404) {
          setState({ status: "missing" });
          return;
        }
        if (!response.ok) throw new Error("Request failed");
        const data = read(await response.json());
        if (!signal.aborted) setState({ status: "ready", data });
      } catch {
        if (!signal.aborted) setState({ status: "error" });
      }
    }

    void load();
    return () => controller.abort();
  }, [read, request, url]);

  function retry() {
    setState({ status: "loading" });
    setRequest(current => current + 1);
  }

  return { state, retry };
}

export function ProgrammeStatus({ status, accreditationState }: Pick<Programme, "status" | "accreditationState">) {
  return <span className="programme-status">
    {accreditationState === "expired" ? "Accreditation expired" : accreditationState === "revoked" ? "Accreditation revoked"
      : status === "accredited" ? "Accredited" : "In accreditation"}
  </span>;
}

export function CopyProgrammePrompt({ programme }: { programme: Programme }) {
  const [message, setMessage] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(programmePrompt(programme));
      setMessage("Prompt copied.");
    } catch {
      setMessage("Could not copy. Open Show prompt on the programme page to copy it manually.");
    }
  }

  return <>
    <button className="programme-button programme-copy" type="button" onClick={copy}>
      Copy prompt for your agent
    </button>
    <span className="programme-copy-message" role="status">{message}</span>
  </>;
}

export function ProgrammePrompt({ programme }: { programme: Programme }) {
  return <details className="programme-prompt" id="agent-prompt">
    <summary>Show prompt</summary>
    <pre>{programmePrompt(programme)}</pre>
  </details>;
}

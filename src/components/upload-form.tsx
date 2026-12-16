"use client";

import { useActionState, useRef } from "react";
import type { UploadState } from "@/app/(app)/matters/[id]/actions";

type Props = { action: (prev: UploadState, form: FormData) => Promise<UploadState> };

const field = "rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm";

export function UploadForm({ action }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(async (prev: UploadState, fd: FormData) => {
    const res = await action(prev, fd);
    if (res?.ok) formRef.current?.reset();
    return res;
  }, null);

  return (
    <form ref={formRef} action={formAction} className="space-y-3 rounded-lg border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <input name="file" type="file" accept=".pdf,.docx,.txt,.md,.html" required className="text-sm" />
        <input name="title" placeholder="Title (optional)" className={`${field} w-48`} />
        <select name="kind" defaultValue="contract" className={field} aria-label="Kind">
          <option value="contract">Contract</option>
          <option value="policy">Policy</option>
          <option value="regulation">Regulation</option>
        </select>
        <select name="lang" defaultValue="en" className={field} aria-label="Language">
          <option value="en">English</option>
          <option value="de">German</option>
        </select>
        <select name="chunker" defaultValue="clause-v1" className={field} aria-label="Chunker">
          <option value="clause-v1">Clause chunks</option>
          <option value="fixed-800">Fixed 800 tokens</option>
        </select>
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-zinc-900 px-3 py-1 text-sm text-white disabled:opacity-50"
        >
          {pending ? "Uploading…" : "Upload"}
        </button>
      </div>
      {state && (
        <p role="status" className={`text-sm ${state.ok ? "text-emerald-700" : "text-red-700"}`}>
          {state.message}
        </p>
      )}
    </form>
  );
}

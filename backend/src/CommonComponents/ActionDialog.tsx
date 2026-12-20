"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import Spinner from "./Spinner";

type Props = {
  title: string;
  confirm: string;
  cancel: string;
  children: ReactNode;
  destructive?: boolean;
  onDismiss: () => void;
  onConfirm: (form: FormData) => Promise<void>;
};

export default function ActionDialog({ title, confirm, cancel, children, destructive, onDismiss, onConfirm }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm(new FormData(event.currentTarget));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-busy={busy}
      className="border-0 rounded p-0 shadow"
      style={{ width: "min(500px, calc(100% - 2rem))" }}
      onCancel={event => {
        event.preventDefault();
        if (!busy) onDismiss();
      }}
      onClick={event => {
        if (!busy && event.target === event.currentTarget) onDismiss();
      }}
    >
      <form className="modal-content" onSubmit={submit}>
        <div className="modal-header p-3 border-bottom justify-content-between">
          <h2 className="modal-title fs-5" id={titleId}>{title}</h2>
          <button type="button" className="btn-close" aria-label={cancel} disabled={busy} onClick={onDismiss} />
        </div>
        <div className="modal-body p-3">{children}</div>
        <div className="modal-footer p-3 border-top gap-2">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onDismiss}>{cancel}</button>
          <button type="submit" className={destructive ? "btn btn-danger" : "btn btn-primary"} disabled={busy}>
            {busy && <Spinner size="sm" color="light" />} {confirm}
          </button>
        </div>
      </form>
    </dialog>
  );
}

"use client";

import { useEffect, useRef } from "react";

/** Bottom sheet di HP, dialog di tengah layar pada layar lebar. */
export default function Sheet({
  open,
  onClose,
  children,
  label,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  label: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={label}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet-inner">
        <div className="sheet-handle" aria-hidden="true" />
        {open && children}
      </div>
    </dialog>
  );
}

"use client";

import { Loader2 } from "lucide-react";
import { useFormStatus } from "react-dom";

// Messaggio mostrato mentre il modulo è in invio (il controllo IA può durare
// fino a un minuto). Va messo dentro il <form>.
export function FormPending({ text }: { text: string }) {
  const { pending } = useFormStatus();
  if (!pending) return null;
  return (
    <p role="status" className="flex w-full items-center gap-2 text-sm text-muted-foreground sm:w-auto sm:mr-auto">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {text}
    </p>
  );
}

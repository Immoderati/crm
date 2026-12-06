"use client";

import { useRef } from "react";
import { Link2 } from "lucide-react";
import { Input, buttonClass } from "@/components/ui";

// Caselle "Aggiungi link" sotto una fonte mancante. Stanno dentro il modulo
// dell'editor: il pulsante usa l'azione del server passata da fuori.
// Invio nella casella = "Aggiungi link" (e non un altro pulsante del modulo).
export function SourceLinkInput({
  name,
  action,
}: {
  name: string;
  action: (formData: FormData) => Promise<void>;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    e.currentTarget.form?.requestSubmit(button.current);
  };
  return (
    <div className="mt-2.5 flex flex-col gap-2 rounded-md bg-muted/50 p-2.5 sm:flex-row sm:items-end">
      <label className="flex min-w-0 flex-[2] flex-col gap-1">
        <span className="text-xs font-medium">Link della fonte</span>
        <Input
          name={`${name}_url`}
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="https://…"
          onKeyDown={onKeyDown}
          className="h-9"
        />
      </label>
      <label className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-xs font-medium">Nome della fonte (facoltativo)</span>
        <Input
          name={`${name}_label`}
          type="text"
          autoComplete="off"
          maxLength={80}
          placeholder="Es. Istat, rapporto 2025"
          onKeyDown={onKeyDown}
          className="h-9"
        />
      </label>
      <button ref={button} formAction={action} className={buttonClass("secondary", "sm", "h-9")}>
        <Link2 aria-hidden />
        Aggiungi link
      </button>
    </div>
  );
}

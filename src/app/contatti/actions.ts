"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const clean = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s.length ? s : null;
};

export async function createContact(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.from("contacts").insert({
    first_name: clean(formData.get("first_name")) ?? "",
    last_name: clean(formData.get("last_name")) ?? "",
    email: clean(formData.get("email")),
    phone: clean(formData.get("phone")),
    company: clean(formData.get("company")),
  });

  if (error) {
    const msg =
      error.code === "23505"
        ? "Esiste già un contatto con questa email."
        : error.code === "23514"
          ? "Inserisci almeno un nome o un'email."
          : "Impossibile salvare il contatto.";
    redirect(`/contatti?error=${encodeURIComponent(msg)}`);
  }

  redirect("/contatti");
}

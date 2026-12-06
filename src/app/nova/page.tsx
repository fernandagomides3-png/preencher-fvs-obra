import { redirect } from "next/navigation";
import { param, type SP } from "@/server/pagina";

/** Endereço antigo da "Nova FVS": o chat agora é a página inicial. Mantido para links salvos. */
export default async function NovaPage(props: PageProps<"/nova">) {
  const sp = (await props.searchParams) as SP;
  const q = new URLSearchParams();
  for (const k of ["servico", "apartamento"]) if (param(sp, k)) q.set(k, param(sp, k));
  redirect(q.size ? `/?${q}` : "/");
}

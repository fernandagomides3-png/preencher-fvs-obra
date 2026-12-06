import { notFound } from "next/navigation";
import { Chat } from "@/components/Chat";
import { estadoConversa } from "@/server/conversas";
import { serializarEstado } from "@/server/serializar";
import { dbDaRequisicao } from "@/server/pagina";
import { iaConfigurada } from "@/server/ia";
import { transcricaoConfigurada } from "@/server/transcricao";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ConversaPage(props: PageProps<"/conversa/[id]">) {
  const { id } = await props.params;
  if (!UUID.test(id)) notFound();
  const db = await dbDaRequisicao();
  const e = await estadoConversa(db, id);
  if (!e) notFound();
  return (
    <Chat
      inicial={JSON.parse(JSON.stringify(serializarEstado(e)))}
      iaAtiva={iaConfigurada()}
      audioAtivo={transcricaoConfigurada()}
    />
  );
}

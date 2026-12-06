import { randomUUID } from "node:crypto";
import { Chat } from "@/components/Chat";
import { saudacaoInicial } from "@/server/conversas";
import { iaConfigurada } from "@/server/ia";
import { dbDaRequisicao, param, type SP } from "@/server/pagina";
import type { EstadoDTO } from "@/server/serializar";
import { transcricaoConfigurada } from "@/server/transcricao";

/**
 * Página inicial = chat de preenchimento da FVS. Abre direto na conversa, sem formulário: a IA
 * pergunta serviço, apartamento e responsável que não forem informados. Links do painel podem
 * pré-selecionar ?servico=&apartamento= (a IA então só pergunta o que faltar).
 */
export default async function Inicio(props: PageProps<"/">) {
  const sp = (await props.searchParams) as SP;
  const db = await dbDaRequisicao();
  const s = await saudacaoInicial(db, {
    servicoId: Number(param(sp, "servico")) || null,
    apartamentoId: Number(param(sp, "apartamento")) || null,
  });

  // Estado provisório: a conversa só é gravada no banco quando o usuário envia a primeira mensagem.
  const inicial: EstadoDTO = {
    id: "",
    servico: s.servico,
    apartamento: s.apartamento,
    responsavel: null,
    perguntados: [],
    mensagens: [{ id: 0, papel: "assistant", conteudo: s.texto, origem: "texto", metadados: null, criadoEm: new Date() }],
    ficha: null,
  };

  return (
    <Chat
      // Chave nova a cada visita: clicar em "Nova FVS" sempre recomeça uma conversa limpa.
      key={randomUUID()}
      inicial={JSON.parse(JSON.stringify(inicial))}
      preSelecao={{ servicoId: s.servico?.id ?? null, apartamentoId: s.apartamento?.id ?? null }}
      iaAtiva={iaConfigurada()}
      audioAtivo={transcricaoConfigurada()}
    />
  );
}

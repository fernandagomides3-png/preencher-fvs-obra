import { asc } from "drizzle-orm";
import { urlBanco } from "@/db";
import * as s from "@/db/schema";
import { PainelAdmin } from "@/components/PainelAdmin";
import { iaConfigurada } from "@/server/ia";
import { transcricaoConfigurada } from "@/server/transcricao";
import { edicaoProtegida } from "@/server/http";
import { opcoesFiltro } from "@/server/painel";
import { dbDaRequisicao } from "@/server/pagina";

function Item({ ok, rotulo, detalhe }: { ok: boolean; rotulo: string; detalhe: string }) {
  return (
    <tr>
      <td>{rotulo}</td>
      <td>
        <span className={`badge ${ok ? "verde" : "laranja"}`}>
          <span className="ic" aria-hidden="true">
            {ok ? "✓" : "!"}
          </span>
          {ok ? "Configurado" : "Pendente"}
        </span>
      </td>
      <td className="mudo">{detalhe}</td>
    </tr>
  );
}

export default async function ConfiguracoesPage() {
  const db = await dbDaRequisicao();
  const op = await opcoesFiltro(db);
  const criterios = await db
    .select({ id: s.criterios.id, servicoId: s.criterios.servicoId, ordem: s.criterios.ordem, nome: s.criterios.nome, ativo: s.criterios.ativo })
    .from(s.criterios)
    .orderBy(asc(s.criterios.servicoId), asc(s.criterios.ordem));

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Configurações</h1>
          <p>Situação das integrações e cadastros administrativos.</p>
        </div>
      </div>
      <div className="cartao">
        <h2>Integrações</h2>
        <div className="tabela-wrap">
          <table>
            <tbody>
              <Item
                ok={Boolean(urlBanco())}
                rotulo="Banco de dados"
                detalhe={urlBanco() ? "PostgreSQL externo (DATABASE_URL)" : "Banco local embutido (PGlite) — apenas para desenvolvimento"}
              />
              <Item ok={iaConfigurada()} rotulo="Inteligência artificial" detalhe={`Claude · modelo ${process.env.ANTHROPIC_MODEL || "claude-opus-5-5"}`} />
              <Item
                ok={transcricaoConfigurada()}
                rotulo="Transcrição de áudio (pt-BR)"
                detalhe={
                  transcricaoConfigurada()
                    ? `OpenAI · modelo ${process.env.TRANSCRIPTION_MODEL || "gpt-4o-transcribe"}`
                    : "Sem OPENAI_API_KEY: o áudio usa o reconhecimento de voz do navegador (Chrome, Edge ou Safari)"
                }
              />
              <Item ok={edicaoProtegida()} rotulo="Proteção da edição de fichas encerradas" detalhe="EDIT_ACCESS_CODE ou ADMIN_TOKEN" />
              <Item ok={Boolean(process.env.ADMIN_TOKEN)} rotulo="Funções administrativas" detalhe="ADMIN_TOKEN" />
            </tbody>
          </table>
        </div>
      </div>
      <div className="cartao">
        <h2>Privacidade (LGPD)</h2>
        <ul className="suave" style={{ margin: 0, paddingLeft: 18 }}>
          <li>
            {transcricaoConfigurada()
              ? "Áudios são enviados ao serviço de transcrição e "
              : "Sem transcrição no servidor, a fala é convertida em texto pelo próprio navegador (que pode usar o serviço do fabricante) e o áudio não chega ao FVSBot. Quando a transcrição do servidor está ativa, os áudios são enviados a ela e "}
            {process.env.STORE_AUDIO === "true"
              ? `ficam armazenados por ${Number(process.env.AUDIO_RETENTION_DAYS) || 30} dias, sendo apagados em seguida.`
              : "não são armazenados: apenas o texto transcrito fica registrado."}
          </li>
          <li>O único dado pessoal coletado é o nome do responsável, usado para rastreabilidade das fichas.</li>
          <li>Mensagens e transcrições são enviadas ao provedor de IA apenas para interpretação da inspeção.</li>
          <li>A identificação por nome não constitui autenticação; a estrutura permite incluir login e perfis de acesso futuramente.</li>
        </ul>
      </div>
      <PainelAdmin
        obras={op.obras}
        torres={op.torres}
        pavimentos={op.pavimentos}
        servicos={op.servicos}
        criterios={criterios}
        habilitado={Boolean(process.env.ADMIN_TOKEN)}
      />
    </>
  );
}

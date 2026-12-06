import { NovaFvs } from "@/components/NovaFvs";
import { opcoesFiltro } from "@/server/painel";
import { dbDaRequisicao, param, type SP } from "@/server/pagina";
import { iaConfigurada } from "@/server/ia";

export default async function NovaPage(props: PageProps<"/nova">) {
  const sp = (await props.searchParams) as SP;
  const db = await dbDaRequisicao();
  const op = await opcoesFiltro(db);
  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Nova FVS</h1>
          <p>Selecione o que já souber; o restante a IA pergunta na conversa.</p>
        </div>
      </div>
      {!iaConfigurada() && (
        <div className="alerta erro">
          A IA não está configurada no servidor (ANTHROPIC_API_KEY). O chat não conseguirá interpretar mensagens até que a chave seja definida.
        </div>
      )}
      <NovaFvs
        servicos={op.servicos}
        apartamentos={op.apartamentos.map((a) => ({ id: a.id, numero: a.numero, pavimento: a.pavNum }))}
        inicial={{ servicoId: param(sp, "servico"), apartamentoId: param(sp, "apartamento") }}
      />
    </>
  );
}

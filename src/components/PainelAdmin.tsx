"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { lerResposta } from "@/lib/resposta";
import { gravarArmazenado, useArmazenado } from "./useArmazenado";

type Props = {
  obras: { id: number; nome: string }[];
  torres: { id: number; nome: string; obraId: number }[];
  pavimentos: { id: number; nome: string; torreId: number }[];
  servicos: { id: number; codigo: string; descricao: string }[];
  criterios: { id: number; servicoId: number; ordem: number; nome: string; ativo: boolean }[];
  habilitado: boolean;
};

const CHAVE = "fvsbot:admin";

export function PainelAdmin({ obras, torres, pavimentos, servicos, criterios, habilitado }: Props) {
  const router = useRouter();
  const salvo = useArmazenado(CHAVE, "sessao");
  const [digitado, setToken] = useState("");
  const token = salvo ?? digitado;
  const autenticado = Boolean(salvo);
  const [msg, setMsg] = useState<{ tipo: "erro" | "ok"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function chamar(corpo: Record<string, unknown>, sucesso: string) {
    setOcupado(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-admin-token": token },
        body: JSON.stringify(corpo),
      });
      const data = await lerResposta(res);
      if (!res.ok) throw new Error(data.erro ?? "Falha.");
      setMsg({ tipo: "ok", texto: sucesso });
      router.refresh();
      return true;
    } catch (e) {
      setMsg({ tipo: "erro", texto: (e as Error).message });
      return false;
    } finally {
      setOcupado(false);
    }
  }

  if (!habilitado)
    return (
      <div className="cartao">
        <h2>Administração</h2>
        <p className="suave">Funções administrativas desativadas. Defina a variável ADMIN_TOKEN no servidor para habilitar os cadastros.</p>
      </div>
    );

  if (!autenticado)
    return (
      <div className="cartao" style={{ maxWidth: 520 }}>
        <h2>Administração</h2>
        {msg && <div className={`alerta ${msg.tipo}`}>{msg.texto}</div>}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await chamar({ acao: "verificar" }, "Acesso liberado.")) gravarArmazenado(CHAVE, token, "sessao");
          }}
        >
          <div className="campo">
            <label htmlFor="adm">Código de administrador</label>
            <input id="adm" type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
          </div>
          <button className="btn primario" disabled={!token || ocupado}>
            Entrar
          </button>
        </form>
      </div>
    );

  return (
    <div className="cartao">
      <div className="cabecalho-pagina" style={{ marginBottom: 8 }}>
        <h2>Administração</h2>
        <button
          className="btn pequeno"
          type="button"
          onClick={() => {
            gravarArmazenado(CHAVE, null, "sessao");
            setToken("");
          }}
        >
          Sair
        </button>
      </div>
      {msg && <div className={`alerta ${msg.tipo}`}>{msg.texto}</div>}
      <div className="grade grade-2">
        <FormTorre obras={obras} ocupado={ocupado} chamar={chamar} />
        <FormApartamento pavimentos={pavimentos} torres={torres} ocupado={ocupado} chamar={chamar} />
        <FormObra servicos={servicos} ocupado={ocupado} chamar={chamar} />
        <FormServico obras={obras} ocupado={ocupado} chamar={chamar} />
        <FormCriterio servicos={servicos} ocupado={ocupado} chamar={chamar} />
        <div>
          <h3>Ativar / desativar critérios</h3>
          <p className="mudo">Critérios não são apagados; a mudança vale para fichas iniciadas depois dela.</p>
          <div className="tabela-wrap" style={{ maxHeight: 320, overflowY: "auto" }}>
            <table>
              <tbody>
                {criterios.map((c) => (
                  <tr key={c.id}>
                    <td>{servicos.find((s) => s.id === c.servicoId)?.codigo}</td>
                    <td>
                      {c.ordem}. {c.nome}
                    </td>
                    <td>
                      <button
                        className="btn pequeno"
                        type="button"
                        disabled={ocupado}
                        onClick={() =>
                          chamar({ acao: "alterarCriterio", criterioId: c.id, ativo: !c.ativo }, c.ativo ? "Critério desativado." : "Critério ativado.")
                        }
                      >
                        {c.ativo ? "Desativar" : "Ativar"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

type Chamar = (c: Record<string, unknown>, sucesso: string) => Promise<boolean>;

function FormTorre({ obras, ocupado, chamar }: { obras: Props["obras"]; ocupado: boolean; chamar: Chamar }) {
  const [obraId, setObraId] = useState(String(obras[0]?.id ?? ""));
  const [nome, setNome] = useState("");
  const [ini, setIni] = useState("1");
  const [pavs, setPavs] = useState("10");
  const [aps, setAps] = useState("3");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          await chamar(
            { acao: "criarTorre", obraId: Number(obraId), nome, pavimentoInicial: Number(ini), pavimentos: Number(pavs), apartamentosPorPavimento: Number(aps) },
            "Torre criada com pavimentos e apartamentos.",
          )
        )
          setNome("");
      }}
    >
      <h3>Nova torre</h3>
      <div className="campo">
        <label>Obra</label>
        <select value={obraId} onChange={(e) => setObraId(e.target.value)}>
          {obras.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
            </option>
          ))}
        </select>
      </div>
      <div className="campo">
        <label>Nome da torre</label>
        <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Torre 2" />
      </div>
      <div className="grade grade-3">
        <div className="campo">
          <label>1º pavimento</label>
          <input type="number" value={ini} onChange={(e) => setIni(e.target.value)} />
        </div>
        <div className="campo">
          <label>Pavimentos</label>
          <input type="number" min={1} value={pavs} onChange={(e) => setPavs(e.target.value)} />
        </div>
        <div className="campo">
          <label>Aptos/pav.</label>
          <input type="number" min={1} value={aps} onChange={(e) => setAps(e.target.value)} />
        </div>
      </div>
      <p className="mudo">Numeração automática: pavimento + sequência (ex.: 101, 102…).</p>
      <button className="btn primario" disabled={ocupado || !nome.trim() || !obraId}>
        Criar torre
      </button>
    </form>
  );
}

function FormApartamento({
  pavimentos,
  torres,
  ocupado,
  chamar,
}: {
  pavimentos: Props["pavimentos"];
  torres: Props["torres"];
  ocupado: boolean;
  chamar: Chamar;
}) {
  const [pav, setPav] = useState(String(pavimentos[0]?.id ?? ""));
  const [numero, setNumero] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await chamar({ acao: "criarApartamento", pavimentoId: Number(pav), numero }, "Apartamento criado.")) setNumero("");
      }}
    >
      <h3>Novo apartamento</h3>
      <div className="campo">
        <label>Pavimento</label>
        <select value={pav} onChange={(e) => setPav(e.target.value)}>
          {pavimentos.map((p) => (
            <option key={p.id} value={p.id}>
              {torres.find((t) => t.id === p.torreId)?.nome} · {p.nome}
            </option>
          ))}
        </select>
      </div>
      <div className="campo">
        <label>Número</label>
        <input value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="104" />
      </div>
      <button className="btn primario" disabled={ocupado || !numero.trim()}>
        Criar apartamento
      </button>
    </form>
  );
}

function FormObra({ servicos, ocupado, chamar }: { servicos: Props["servicos"]; ocupado: boolean; chamar: Chamar }) {
  const [codigo, setCodigo] = useState("");
  const [nome, setNome] = useState("");
  const [sel, setSel] = useState<number[]>(servicos.map((s) => s.id));
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await chamar({ acao: "criarObra", codigo, nome, servicoIds: sel }, "Obra criada. Cadastre as torres em seguida.")) {
          setCodigo("");
          setNome("");
        }
      }}
    >
      <h3>Nova obra</h3>
      <div className="grade grade-2">
        <div className="campo">
          <label>Código</label>
          <input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="OBRA-02" />
        </div>
        <div className="campo">
          <label>Nome</label>
          <input value={nome} onChange={(e) => setNome(e.target.value)} />
        </div>
      </div>
      <div className="campo">
        <label>Serviços previstos</label>
        {servicos.map((s) => (
          <label key={s.id} style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--texto)" }}>
            <input
              type="checkbox"
              style={{ width: 16, minHeight: 16 }}
              checked={sel.includes(s.id)}
              onChange={(e) => setSel(e.target.checked ? [...sel, s.id] : sel.filter((x) => x !== s.id))}
            />
            {s.codigo} — {s.descricao}
          </label>
        ))}
      </div>
      <button className="btn primario" disabled={ocupado || !codigo.trim() || !nome.trim()}>
        Criar obra
      </button>
    </form>
  );
}

function FormServico({ obras, ocupado, chamar }: { obras: Props["obras"]; ocupado: boolean; chamar: Chamar }) {
  const [codigo, setCodigo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [sinonimos, setSinonimos] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await chamar({ acao: "criarServico", codigo, descricao, sinonimos, obraIds: obras.map((o) => o.id) }, "Serviço criado. Cadastre os critérios.")) {
          setCodigo("");
          setDescricao("");
          setSinonimos("");
        }
      }}
    >
      <h3>Novo serviço</h3>
      <div className="grade grade-2">
        <div className="campo">
          <label>Código</label>
          <input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="FVS.10 V01" />
        </div>
        <div className="campo">
          <label>Descrição</label>
          <input value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </div>
      </div>
      <div className="campo">
        <label>Termos usuais (ajudam a IA a reconhecer o serviço)</label>
        <input value={sinonimos} onChange={(e) => setSinonimos(e.target.value)} placeholder="contrapiso, regularização…" />
      </div>
      <p className="mudo">O serviço será previsto em todas as obras cadastradas.</p>
      <button className="btn primario" disabled={ocupado || !codigo.trim() || descricao.trim().length < 3}>
        Criar serviço
      </button>
    </form>
  );
}

function FormCriterio({ servicos, ocupado, chamar }: { servicos: Props["servicos"]; ocupado: boolean; chamar: Chamar }) {
  const [servicoId, setServicoId] = useState(String(servicos[0]?.id ?? ""));
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState("Verificações");
  const [metodologia, setMetodologia] = useState("");
  const [tolerancia, setTolerancia] = useState("Não especificada no documento.");
  const [tolMm, setTolMm] = useState("");
  const [medicao, setMedicao] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await chamar(
          {
            acao: "criarCriterio",
            servicoId: Number(servicoId),
            nome,
            tipo,
            metodologia,
            tolerancia,
            toleranciaMaxMm: tolMm ? Number(tolMm.replace(",", ".")) : null,
            toleranciaComparavel: Boolean(tolMm),
            requerMedicao: medicao,
          },
          "Critério criado (vale para fichas iniciadas a partir de agora).",
        );
        if (ok) {
          setNome("");
          setMetodologia("");
        }
      }}
    >
      <h3>Novo critério</h3>
      <div className="campo">
        <label>Serviço</label>
        <select value={servicoId} onChange={(e) => setServicoId(e.target.value)}>
          {servicos.map((s) => (
            <option key={s.id} value={s.id}>
              {s.codigo} — {s.descricao}
            </option>
          ))}
        </select>
      </div>
      <div className="grade grade-2">
        <div className="campo">
          <label>Nome</label>
          <input value={nome} onChange={(e) => setNome(e.target.value)} />
        </div>
        <div className="campo">
          <label>Tipo</label>
          <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option>Verificações</option>
            <option>Condições de início</option>
          </select>
        </div>
      </div>
      <div className="campo">
        <label>Metodologia (conforme documento de referência)</label>
        <textarea rows={3} value={metodologia} onChange={(e) => setMetodologia(e.target.value)} />
      </div>
      <div className="grade grade-2">
        <div className="campo">
          <label>Tolerância (texto do documento)</label>
          <input value={tolerancia} onChange={(e) => setTolerancia(e.target.value)} />
        </div>
        <div className="campo">
          <label>Valor máx. em mm p/ comparação (opcional)</label>
          <input value={tolMm} onChange={(e) => setTolMm(e.target.value)} inputMode="decimal" />
        </div>
      </div>
      <label style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--texto)" }}>
        <input type="checkbox" style={{ width: 16, minHeight: 16 }} checked={medicao} onChange={(e) => setMedicao(e.target.checked)} />
        Depende de medição
      </label>
      <button className="btn primario" style={{ marginTop: 8 }} disabled={ocupado || nome.trim().length < 2 || metodologia.trim().length < 5}>
        Criar critério
      </button>
    </form>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { lerResposta } from "@/lib/resposta";
import type { EstadoDTO } from "@/server/serializar";
import { SeloStatus } from "./Selos";
import { CHAVE_RESPONSAVEL, gravarArmazenado } from "./useArmazenado";

type Gravacao =
  | { fase: "ociosa" }
  | { fase: "gravando" }
  | { fase: "transcrevendo" }
  | { fase: "revisando"; audioId: string | null; texto: string };

// Reconhecimento de voz do navegador (Web Speech API) — tipos mínimos, pois não fazem parte do lib.dom.
type ResultadoFala = { isFinal: boolean; 0: { transcript: string } };
type EventoFala = { resultIndex: number; results: { length: number; [i: number]: ResultadoFala } };
type Reconhecedor = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: EventoFala) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type ConstrutorReconhecedor = new () => Reconhecedor;

function reconhecedorDoNavegador(): ConstrutorReconhecedor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: ConstrutorReconhecedor; webkitSpeechRecognition?: ConstrutorReconhecedor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const MAX_SEGUNDOS = 180;
// Voz comprimida a 32 kbps: 3 min ≈ 0,7 MB, bem abaixo do limite de 4,5 MB por requisição da Vercel.
const AUDIO_BITS_POR_SEGUNDO = 32_000;
const AUDIO_MAX_ENVIO = 4 * 1024 * 1024;

function escolherMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const opcoes = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"];
  return opcoes.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}

function hora(d: string | Date) {
  return new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

type PreSelecao = { servicoId: number | null; apartamentoId: number | null };

export function Chat({
  inicial,
  iaAtiva,
  audioAtivo,
  preSelecao,
}: {
  inicial: EstadoDTO;
  iaAtiva: boolean;
  audioAtivo: boolean;
  /** Página inicial: a conversa ainda não existe e é criada na primeira mensagem. */
  preSelecao?: PreSelecao;
}) {
  const [estado, setEstado] = useState<EstadoDTO>(inicial);
  const conversaId = useRef<string | null>(inicial.id || null);

  /** Cria a conversa no banco na primeira interação e passa a URL para /conversa/<id>. */
  async function garantirConversa(): Promise<string> {
    if (conversaId.current) return conversaId.current;
    const res = await fetch("/api/conversas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(preSelecao ?? {}),
    });
    const data = await lerResposta(res);
    if (!res.ok || !data.id) throw new Error(data.erro ?? "Não foi possível iniciar a conversa.");
    conversaId.current = data.id as string;
    // Recarregar a página ou compartilhar o link reabre esta mesma conversa.
    window.history.replaceState(null, "", `/conversa/${data.id}`);
    return data.id as string;
  }

  // Guarda o nome do responsável identificado para pré-preencher revisões e edições de fichas.
  useEffect(() => {
    if (estado.responsavel) gravarArmazenado(CHAVE_RESPONSAVEL, estado.responsavel);
  }, [estado.responsavel]);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [pendenteUsuario, setPendenteUsuario] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [grav, setGrav] = useState<Gravacao>({ fase: "ociosa" });
  const [segundos, setSegundos] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const fim = useRef<HTMLDivElement>(null);
  // Modo navegador: usado quando o servidor não tem transcrição configurada.
  const reconhecedor = useRef<Reconhecedor | null>(null);
  const falaFinal = useRef("");
  const ouvindo = useRef(false);
  const [falaParcial, setFalaParcial] = useState("");
  // Detectado só no cliente (após a hidratação), para não divergir do HTML do servidor.
  const [vozNavegador, setVozNavegador] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setVozNavegador(Boolean(reconhecedorDoNavegador())), 0);
    return () => clearTimeout(t);
  }, []);
  const modoAudio: "servidor" | "navegador" | null = audioAtivo ? "servidor" : vozNavegador ? "navegador" : null;

  useEffect(() => {
    fim.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [estado.mensagens.length, pendenteUsuario, enviando]);

  const gravando = grav.fase === "gravando";
  useEffect(() => {
    if (!gravando) return;
    const inicio = Date.now();
    const t = setInterval(() => {
      const s = Math.floor((Date.now() - inicio) / 1000);
      setSegundos(s);
      if (s >= MAX_SEGUNDOS) {
        if (recorder.current?.state === "recording") recorder.current.stop();
        if (ouvindo.current) encerrarFala();
      }
    }, 250);
    return () => clearInterval(t);
  }, [gravando]);

  // Libera o microfone se a página for fechada no meio da fala.
  useEffect(() => () => reconhecedor.current?.abort(), []);

  function iniciarFala() {
    const Ctor = reconhecedorDoNavegador();
    if (!Ctor) return;
    setErro(null);
    falaFinal.current = "";
    setFalaParcial("");
    const rec = new Ctor();
    rec.lang = "pt-BR";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let parcial = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) falaFinal.current += r[0].transcript.trim() + " ";
        else parcial += r[0].transcript;
      }
      setFalaParcial((falaFinal.current + parcial).trim());
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      ouvindo.current = false;
      setErro(
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "Permissão de microfone negada. Libere o microfone nas configurações do navegador para gravar."
          : e.error === "network"
            ? "O reconhecimento de voz do navegador precisa de internet. Verifique a conexão e tente novamente."
            : e.error === "language-not-supported"
              ? "Este navegador não reconhece fala em português. Use o Chrome ou o Edge."
              : "Falha no reconhecimento de voz do navegador.",
      );
    };
    rec.onend = () => {
      // O navegador encerra sozinho após pausas longas; retoma enquanto o usuário não clicar em Parar.
      if (ouvindo.current) {
        try {
          rec.start();
          return;
        } catch {
          /* segue para a revisão */
        }
      }
      ouvindo.current = false;
      reconhecedor.current = null;
      const textoFinal = (falaFinal.current || "").trim();
      setFalaParcial("");
      if (!textoFinal) {
        setErro((atual) => atual ?? "Nenhuma fala reconhecida. Fale mais perto do microfone e tente novamente.");
        setGrav({ fase: "ociosa" });
      } else {
        setGrav({ fase: "revisando", audioId: null, texto: textoFinal });
      }
    };
    reconhecedor.current = rec;
    ouvindo.current = true;
    try {
      rec.start();
    } catch {
      ouvindo.current = false;
      setErro("Não foi possível iniciar o reconhecimento de voz.");
      return;
    }
    setSegundos(0);
    setGrav({ fase: "gravando" });
  }

  function encerrarFala() {
    ouvindo.current = false;
    setGrav({ fase: "transcrevendo" });
    reconhecedor.current?.stop();
  }

  async function enviar(conteudo: string, origem: "texto" | "audio", audioId?: string) {
    const msg = conteudo.trim();
    if (!msg || enviando) return;
    setEnviando(true);
    setErro(null);
    setPendenteUsuario(msg);
    try {
      const id = await garantirConversa();
      const res = await fetch(`/api/conversas/${id}/mensagens`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: msg, origem, audioId: audioId ?? null }),
      });
      const data = await lerResposta(res);
      if (!res.ok) throw new Error(data.erro ?? "Falha ao enviar a mensagem.");
      setEstado(data);
      if (origem === "texto") setTexto("");
      else setGrav({ fase: "ociosa" });
    } catch (err) {
      setErro((err as Error).message);
      // Recarrega o estado real (a mensagem pode ter sido registrada).
      if (conversaId.current)
        fetch(`/api/conversas/${conversaId.current}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => d && setEstado(d))
          .catch(() => {});
    } finally {
      setPendenteUsuario(null);
      setEnviando(false);
    }
  }

  async function iniciarGravacao() {
    if (modoAudio === "navegador") return iniciarFala();
    setErro(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErro("Este navegador não permite gravação de áudio. Use um navegador atualizado (Chrome, Edge, Safari ou Firefox) em conexão HTTPS.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mime = escolherMime();
      const opcoes: MediaRecorderOptions = { audioBitsPerSecond: AUDIO_BITS_POR_SEGUNDO };
      if (mime) opcoes.mimeType = mime;
      const rec = new MediaRecorder(stream, opcoes);
      chunks.current = [];
      rec.ondataavailable = (e) => e.data.size > 0 && chunks.current.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: rec.mimeType || mime || "audio/webm" });
        void transcrever(blob);
      };
      recorder.current = rec;
      rec.start(1000);
      setSegundos(0);
      setGrav({ fase: "gravando" });
    } catch (err) {
      const nome = (err as Error).name;
      setErro(
        nome === "NotAllowedError"
          ? "Permissão de microfone negada. Libere o microfone nas configurações do navegador para gravar."
          : "Não foi possível acessar o microfone.",
      );
    }
  }

  function pararGravacao() {
    if (ouvindo.current) return encerrarFala();
    if (recorder.current?.state === "recording") recorder.current.stop();
    setGrav({ fase: "transcrevendo" });
  }

  async function transcrever(blob: Blob) {
    setGrav({ fase: "transcrevendo" });
    if (blob.size < 1000) {
      setErro("Gravação muito curta. Tente novamente.");
      setGrav({ fase: "ociosa" });
      return;
    }
    if (blob.size > AUDIO_MAX_ENVIO) {
      setErro("Gravação grande demais para envio. Grave um áudio mais curto ou divida a fala em partes.");
      setGrav({ fase: "ociosa" });
      return;
    }
    try {
      const fd = new FormData();
      fd.append("audio", blob, "gravacao");
      const id = await garantirConversa();
      const res = await fetch(`/api/conversas/${id}/audio`, { method: "POST", body: fd });
      const data = await lerResposta(res);
      if (!res.ok) throw new Error(data.erro ?? "Falha na transcrição.");
      setGrav({ fase: "revisando", audioId: data.audioId, texto: data.texto });
    } catch (err) {
      setErro((err as Error).message);
      setGrav({ fase: "ociosa" });
    }
  }

  const ficha = estado.ficha;
  const respondidos = ficha?.criterios.filter((c) => c.status) ?? [];
  const pendentes = ficha?.criterios.filter((c) => !c.status) ?? [];
  const total = ficha?.criterios.length ?? 0;
  const finalizada = ficha?.status === "FINALIZADA";
  const bloqueado = enviando || grav.fase !== "ociosa" || !iaAtiva;

  return (
    <div className="chat-layout">
      <section className="chat" aria-label="Conversa">
        <div className="chat-topo">
          <div className="ident">
            {ficha ? (
              <>
                <strong>
                  {ficha.servico.descricao} · Ap. {ficha.apartamento}
                </strong>
                <div className="mudo">
                  {ficha.codigo} · {ficha.servico.codigo} · {ficha.pavimento} · {ficha.responsavel}
                </div>
              </>
            ) : (
              <>
                <strong>Nova FVS</strong>
                <div className="mudo">
                  Serviço: {estado.servico?.descricao ?? "—"} · Apartamento: {estado.apartamento?.numero ?? "—"} · Responsável:{" "}
                  {estado.responsavel ?? "—"}
                </div>
              </>
            )}
          </div>
          <div className="acoes-linha">
            {ficha && (
              <Link className="btn pequeno" href={`/fichas/${ficha.id}`}>
                {finalizada ? "Ver ficha" : "Revisar ficha"}
              </Link>
            )}
            {estado.mensagens.length > 1 && (
              <Link className="btn pequeno" href="/" title="Começar outra inspeção">
                ＋ Nova FVS
              </Link>
            )}
          </div>
        </div>

        <div className="mensagens" aria-live="polite">
          {estado.mensagens.map((m) => {
            const meta = (m.metadados ?? {}) as { link?: string; erro?: boolean; prontaParaRevisao?: boolean };
            return (
              <div key={m.id} className={`msg ${m.papel}${meta.erro ? " erro" : ""}`}>
                {m.conteudo}
                {meta.link && (
                  <div className="acao-msg">
                    <Link className="btn pequeno" href={meta.link}>
                      {meta.prontaParaRevisao ? "Revisar e encerrar a ficha" : "Abrir ficha"}
                    </Link>
                  </div>
                )}
                <div className="meta">
                  {m.origem === "audio" ? "🎤 áudio transcrito · " : ""}
                  {hora(m.criadoEm)}
                </div>
              </div>
            );
          })}
          {pendenteUsuario && <div className="msg user">{pendenteUsuario}</div>}
          {enviando && <div className="digitando">FVSBot está analisando…</div>}
          <div ref={fim} />
        </div>

        {erro && (
          <div className="alerta erro" style={{ margin: "0 10px 8px" }} role="alert">
            {erro}
          </div>
        )}
        {!iaAtiva && (
          <div className="alerta aviso" style={{ margin: "0 10px 8px" }}>
            A IA não está configurada no servidor; não é possível enviar mensagens.
          </div>
        )}

        {grav.fase === "revisando" ? (
          <div className="transcricao">
            <label htmlFor="transcricao">Transcrição do áudio — confira números, unidades e termos técnicos antes de enviar</label>
            <textarea
              id="transcricao"
              rows={4}
              value={grav.texto}
              onChange={(e) => setGrav({ ...grav, texto: e.target.value })}
              maxLength={4000}
            />
            <div className="acoes-linha" style={{ marginTop: 8 }}>
              <button
                className="btn primario"
                type="button"
                disabled={enviando || !grav.texto.trim()}
                onClick={() => enviar(grav.texto, "audio", grav.audioId ?? undefined)}
              >
                Enviar transcrição
              </button>
              <button className="btn" type="button" disabled={enviando} onClick={() => setGrav({ fase: "ociosa" })}>
                Descartar
              </button>
            </div>
          </div>
        ) : (
          <form
            className="compositor"
            onSubmit={(e) => {
              e.preventDefault();
              void enviar(texto, "texto");
            }}
          >
            {grav.fase === "gravando" ? (
              <div style={{ flex: 1, alignSelf: "center" }}>
                Gravando… {String(Math.floor(segundos / 60)).padStart(1, "0")}:{String(segundos % 60).padStart(2, "0")}{" "}
                <span className="mudo">(máx. 3 min)</span>
                {modoAudio === "navegador" && (
                  <div className="suave" style={{ marginTop: 4 }}>
                    {falaParcial || "Pode falar — o texto aparece aqui enquanto você fala."}
                  </div>
                )}
              </div>
            ) : grav.fase === "transcrevendo" ? (
              <div style={{ flex: 1, alignSelf: "center" }} className="suave">
                Transcrevendo o áudio…
              </div>
            ) : (
              <textarea
                aria-label="Mensagem"
                placeholder={
                  finalizada
                    ? "Ficha encerrada"
                    : ficha
                      ? "Descreva a inspeção…"
                      : "Ex.: revestimento, apartamento 302, sou a Fernanda"
                }
                autoFocus
                value={texto}
                rows={2}
                maxLength={4000}
                disabled={bloqueado}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void enviar(texto, "texto");
                  }
                }}
              />
            )}
            {grav.fase === "gravando" ? (
              <button className="btn gravando" type="button" onClick={pararGravacao} aria-label="Parar gravação">
                ■ Parar
              </button>
            ) : (
              <button
                className="btn"
                type="button"
                onClick={iniciarGravacao}
                disabled={bloqueado || !modoAudio}
                title={
                  modoAudio === "servidor"
                    ? "Gravar áudio"
                    : modoAudio === "navegador"
                      ? "Gravar áudio (reconhecimento de voz do navegador)"
                      : "Este navegador não reconhece voz. Use o Chrome ou o Edge."
                }
                aria-label="Gravar áudio"
              >
                🎤
              </button>
            )}
            <button className="btn primario" type="submit" disabled={bloqueado || !texto.trim()}>
              Enviar
            </button>
          </form>
        )}
      </section>

      <aside className="painel-lateral" aria-label="Progresso da ficha">
        {ficha ? (
          <>
            <div className="cartao">
              <h3>Progresso</h3>
              <div className="medidor">
                <span className="grande" style={{ fontSize: "1.6rem" }}>
                  {respondidos.length}/{total}
                </span>
                <span className="suave">critérios classificados</span>
              </div>
              <div className="progresso" aria-hidden="true">
                <div style={{ width: `${total ? (respondidos.length / total) * 100 : 0}%` }} />
              </div>
              {pendentes.length === 0 && !finalizada && (
                <Link className="btn sucesso" style={{ marginTop: 12, width: "100%" }} href={`/fichas/${ficha.id}`}>
                  Revisar e encerrar
                </Link>
              )}
              {finalizada && (
                <a className="btn" style={{ marginTop: 12, width: "100%" }} href={`/api/fichas/${ficha.id}/pdf`} target="_blank" rel="noreferrer">
                  Gerar PDF
                </a>
              )}
            </div>
            <div className="cartao">
              <h3>Pendentes ({pendentes.length})</h3>
              {pendentes.length === 0 ? (
                <p className="mudo">Nenhum critério pendente.</p>
              ) : (
                <ul className="lista-crit">
                  {pendentes.map((c) => (
                    <li key={c.criterioId} className={estado.perguntados.includes(c.criterioId) ? "perguntado" : ""}>
                      <details>
                        <summary>
                          {c.ordem}. {c.nome}
                        </summary>
                        <div className="metodologia">{c.metodologia}</div>
                        <div className="mudo">Tolerância: {c.tolerancia}</div>
                      </details>
                      <SeloStatus status={null} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="cartao">
              <h3>Registrados ({respondidos.length})</h3>
              {respondidos.length === 0 ? (
                <p className="mudo">Nenhum critério registrado ainda.</p>
              ) : (
                <ul className="lista-crit">
                  {respondidos.map((c) => (
                    <li key={c.criterioId}>
                      <div>
                        {c.ordem}. {c.nome}
                        {(c.observacao || c.medicao) && (
                          <div className="mudo">{[c.medicao && `Medição: ${c.medicao}`, c.observacao].filter(Boolean).join(" · ")}</div>
                        )}
                      </div>
                      <SeloStatus status={c.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        ) : (
          <div className="cartao">
            <h3>Identificação</h3>
            <p className="suave">A ficha é criada assim que serviço, apartamento e responsável estiverem identificados.</p>
            <ul className="lista-crit">
              <li>
                Serviço <strong>{estado.servico?.descricao ?? "pendente"}</strong>
              </li>
              <li>
                Apartamento <strong>{estado.apartamento?.numero ?? "pendente"}</strong>
              </li>
              <li>
                Responsável <strong>{estado.responsavel ?? "pendente"}</strong>
              </li>
            </ul>
          </div>
        )}
        <p className="mudo">
          {modoAudio === "navegador"
            ? "A fala é convertida em texto pelo reconhecimento de voz do próprio navegador (que pode usar o serviço do fabricante, como Google ou Microsoft). O áudio não chega ao FVSBot — apenas o texto conferido por você é guardado."
            : "Áudios são enviados ao serviço de transcrição e, por padrão, não ficam armazenados — apenas o texto transcrito é guardado na ficha."}
        </p>
      </aside>
    </div>
  );
}

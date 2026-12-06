/**
 * Transcrição de áudio (pt-BR) via API de transcrição da OpenAI.
 * A API da Anthropic não oferece reconhecimento de voz; por isso esta integração
 * fica isolada aqui e pode ser trocada por outro provedor sem afetar o restante.
 */

// Padrão de 4 MB: a Vercel recusa corpos de requisição acima de 4,5 MB antes de chegar à rota.
export const AUDIO_MAX_BYTES = Number(process.env.AUDIO_MAX_BYTES) || 4 * 1024 * 1024;
export const AUDIO_MIME_PERMITIDOS = [
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/aac",
  "audio/x-m4a",
  "audio/m4a",
];

const VOCABULARIO =
  "Inspeção de obra, Ficha de Verificação de Serviço (FVS). Termos: revestimento cerâmico, porcelanato, tardoz, " +
  "argamassa colante, dupla camada, emboço, reboco, rejunte, junta de assentamento, paginação, planeza, desnível, " +
  "ressalto, régua de alumínio, teste de percussão, som cavo, bancada, nível de bolha, trena, parafusos do suporte, " +
  "massa plástica, silicone, terminalidade, apartamento, pavimento, milímetros (mm), centímetros, aprovado, reprovado, " +
  "não aplicável, não avaliado.";

export class TranscricaoError extends Error {}

export function transcricaoConfigurada(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

export function mimeBase(mime: string): string {
  return mime.split(";")[0].trim().toLowerCase();
}

function extensao(mime: string): string {
  const m = mimeBase(mime);
  if (m.includes("webm")) return "webm";
  if (m.includes("ogg")) return "ogg";
  if (m.includes("mp4") || m.includes("m4a") || m.includes("aac")) return "m4a";
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  if (m.includes("wav")) return "wav";
  return "webm";
}

export async function transcrever(audio: Blob, mime: string): Promise<{ texto: string; modelo: string }> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new TranscricaoError("O serviço de transcrição não está configurado no servidor (OPENAI_API_KEY ausente).");
  const modelo = process.env.TRANSCRIPTION_MODEL || "gpt-4o-transcribe";
  const form = new FormData();
  form.append("file", new File([audio], `audio.${extensao(mime)}`, { type: mimeBase(mime) }));
  form.append("model", modelo);
  form.append("language", "pt");
  form.append("prompt", VOCABULARIO);
  form.append("response_format", "json");
  form.append("temperature", "0");

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90_000);
  try {
    const res = await fetch(process.env.TRANSCRIPTION_API_URL || "https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const status = res.status;
      if (status === 401) throw new TranscricaoError("Credencial do serviço de transcrição inválida.");
      if (status === 429) throw new TranscricaoError("Limite do serviço de transcrição atingido. Tente em instantes.");
      throw new TranscricaoError(`Falha na transcrição (HTTP ${status}).`);
    }
    const data = (await res.json()) as { text?: string };
    const texto = (data.text ?? "").trim();
    if (!texto) throw new TranscricaoError("Não foi possível reconhecer fala no áudio. Tente gravar novamente.");
    return { texto, modelo };
  } catch (err) {
    if (err instanceof TranscricaoError) throw err;
    if ((err as Error).name === "AbortError") throw new TranscricaoError("Tempo esgotado na transcrição.");
    throw new TranscricaoError("Não foi possível contatar o serviço de transcrição.");
  } finally {
    clearTimeout(timer);
  }
}

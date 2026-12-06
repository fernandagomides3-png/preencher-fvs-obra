/**
 * Lê a resposta de uma chamada à API sem lançar exceção quando o corpo não é JSON.
 * Na Vercel, quando a plataforma interrompe a requisição antes da rota (corpo grande demais,
 * tempo limite da função), a resposta é uma página de texto — aqui ela vira uma mensagem clara.
 */
const MENSAGEM_POR_STATUS: Record<number, string> = {
  413: "O envio é grande demais para o servidor. Grave um áudio mais curto ou envie a mensagem por texto.",
  429: "Muitas requisições. Aguarde um instante e tente novamente.",
  500: "Erro interno no servidor. Tente novamente; se persistir, avise o administrador.",
  502: "O servidor não conseguiu concluir a operação. Tente novamente.",
  503: "Serviço temporariamente indisponível. Tente novamente em instantes.",
  504: "O servidor demorou demais para responder. Verifique se a ação foi registrada antes de repetir.",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function lerResposta(res: Response): Promise<any> {
  const texto = await res.text().catch(() => "");
  try {
    return JSON.parse(texto);
  } catch {
    if (res.ok) return { erro: "Resposta inesperada do servidor." };
    return { erro: MENSAGEM_POR_STATUS[res.status] ?? `Falha na comunicação com o servidor (código ${res.status}).` };
  }
}

import type { EstadoConversa } from "./conversas";
import type { FichaCompleta } from "./fichas";

/** Dados da ficha expostos ao navegador (sem campos internos). */
export function serializarFicha(f: NonNullable<FichaCompleta>) {
  return {
    id: f.ficha.id,
    codigo: f.codigo,
    status: f.ficha.status,
    versao: f.ficha.versao,
    iniciadaEm: f.ficha.iniciadaEm,
    finalizadaEm: f.ficha.finalizadaEm,
    obra: f.obra.nome,
    torre: f.torre.nome,
    pavimento: f.pavimento.nome,
    apartamento: f.apartamento.numero,
    servico: { codigo: f.servico.codigo, descricao: f.servico.descricao },
    responsavel: f.responsavel.nome,
    situacao: f.situacao,
    resultado: f.resultado,
    contagem: f.contagem,
    criterios: f.criterios.map((c) => ({
      criterioId: c.criterioId,
      ordem: c.ordem,
      nome: c.nome,
      tipo: c.tipo,
      metodologia: c.metodologia,
      tolerancia: c.tolerancia,
      requerMedicao: c.requerMedicao,
      notaValidacao: c.notaValidacao,
      status: c.status,
      observacao: c.observacao,
      evidencia: c.evidencia,
      medicao: c.medicao,
      origem: c.origem,
    })),
  };
}

export type FichaDTO = ReturnType<typeof serializarFicha>;

export function serializarEstado(e: EstadoConversa) {
  return {
    id: e.conversa.id,
    servico: e.servico ? { id: e.servico.id, codigo: e.servico.codigo, descricao: e.servico.descricao } : null,
    apartamento: e.apartamento ? { id: e.apartamento.id, numero: e.apartamento.numero } : null,
    responsavel: e.conversa.responsavelNome,
    perguntados: e.conversa.ultimosCriteriosPerguntados,
    mensagens: e.mensagens,
    ficha: e.ficha ? serializarFicha(e.ficha) : null,
  };
}

export type EstadoDTO = ReturnType<typeof serializarEstado>;

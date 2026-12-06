import PDFDocument from "pdfkit";
import { STATUS_LABEL, rotuloSituacao, type StatusCriterio } from "@/lib/dominio";
import type { FichaCompleta } from "./fichas";
import type { Relatorio } from "./relatorios";

const A4 = { margin: 36 };
const COR = { texto: "#1f2933", suave: "#52606d", linha: "#cbd2d9", cabecalho: "#e9eef3", marca: "#123b5d" };
const STATUS_COR: Record<StatusCriterio, string> = {
  APROVADO: "#1d6b33",
  REPROVADO: "#b3261e",
  NAO_AVALIADO: "#b35a00",
  NAO_APLICAVEL: "#52606d",
};

function dataHora(d: Date | string | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toLocaleString("pt-BR", { timeZone: process.env.APP_TIMEZONE || "America/Sao_Paulo" });
}

function paraBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

type Coluna = { titulo: string; largura: number; alinhar?: "left" | "center" | "right" };

/** Desenha uma tabela com quebra de página e repetição do cabeçalho. */
function tabela(
  doc: PDFKit.PDFDocument,
  colunas: Coluna[],
  linhas: { celulas: string[]; cores?: (string | undefined)[]; negrito?: boolean[] }[],
  fonte = 7.5,
) {
  const x0 = doc.page.margins.left;
  const pad = 3;
  const limite = () => doc.page.height - doc.page.margins.bottom - 24;

  const cabecalho = () => {
    doc.font("Helvetica-Bold").fontSize(fonte);
    const h = Math.max(...colunas.map((c) => doc.heightOfString(c.titulo, { width: c.largura - pad * 2 }))) + pad * 2;
    let x = x0;
    const y = doc.y;
    doc.rect(x0, y, colunas.reduce((a, c) => a + c.largura, 0), h).fill(COR.cabecalho);
    doc.fillColor(COR.texto);
    for (const c of colunas) {
      doc.text(c.titulo, x + pad, y + pad, { width: c.largura - pad * 2, align: c.alinhar ?? "left" });
      x += c.largura;
    }
    doc.y = y + h;
  };

  cabecalho();
  for (const l of linhas) {
    const alturas = l.celulas.map((t, i) => {
      doc.font(l.negrito?.[i] ? "Helvetica-Bold" : "Helvetica").fontSize(fonte);
      return doc.heightOfString(t || " ", { width: colunas[i].largura - pad * 2 });
    });
    const h = Math.max(...alturas) + pad * 2;
    if (doc.y + h > limite()) {
      doc.addPage();
      cabecalho();
    }
    const y = doc.y;
    let x = x0;
    l.celulas.forEach((t, i) => {
      doc
        .font(l.negrito?.[i] ? "Helvetica-Bold" : "Helvetica")
        .fontSize(fonte)
        .fillColor(l.cores?.[i] ?? COR.texto)
        .text(t || "—", x + pad, y + pad, { width: colunas[i].largura - pad * 2, align: colunas[i].alinhar ?? "left" });
      x += colunas[i].largura;
    });
    doc
      .moveTo(x0, y + h)
      .lineTo(x0 + colunas.reduce((a, c) => a + c.largura, 0), y + h)
      .lineWidth(0.5)
      .strokeColor(COR.linha)
      .stroke();
    doc.y = y + h;
  }
  doc.x = x0;
  doc.fillColor(COR.texto);
}

function rodapePaginas(doc: PDFKit.PDFDocument, texto: string) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const y = doc.page.height - doc.page.margins.bottom - 10;
    doc
      .font("Helvetica")
      .fontSize(7)
      .fillColor(COR.suave)
      .text(`${texto} — página ${i + 1} de ${range.count}`, doc.page.margins.left, y, {
        width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
        align: "center",
        lineBreak: false,
      });
  }
}

function campo(doc: PDFKit.PDFDocument, rotulo: string, valor: string, x: number, y: number, w: number) {
  doc.font("Helvetica").fontSize(7).fillColor(COR.suave).text(rotulo.toUpperCase(), x, y, { width: w });
  doc.font("Helvetica-Bold").fontSize(9).fillColor(COR.texto).text(valor, x, y + 9, { width: w });
}

export async function pdfFicha(f: NonNullable<FichaCompleta>): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margins: { top: A4.margin, bottom: A4.margin, left: A4.margin, right: A4.margin }, bufferPages: true, info: { Title: `${f.codigo} — ${f.servico.codigo}`, Author: "FVSBot" } });
  const W = doc.page.width - A4.margin * 2;
  const x0 = A4.margin;

  // Cabeçalho
  doc.rect(x0, A4.margin, W, 34).fill(COR.marca);
  doc
    .font("Helvetica-Bold")
    .fontSize(13)
    .fillColor("#ffffff")
    .text("FICHA DE VERIFICAÇÃO DE SERVIÇO", x0 + 10, A4.margin + 6, { width: W - 20 });
  doc.font("Helvetica").fontSize(8.5).text(`${f.servico.codigo} — ${f.servico.descricao}`, x0 + 10, A4.margin + 21, { width: W - 140 });
  doc.font("Helvetica-Bold").fontSize(10).text(f.codigo, x0 + W - 130, A4.margin + 12, { width: 120, align: "right" });

  let y = A4.margin + 44;
  const col = W / 4;
  campo(doc, "Obra", f.obra.nome, x0, y, col - 6);
  campo(doc, "Torre", f.torre.nome, x0 + col, y, col - 6);
  campo(doc, "Pavimento", f.pavimento.nome, x0 + col * 2, y, col - 6);
  campo(doc, "Apartamento", f.apartamento.numero, x0 + col * 3, y, col - 6);
  y += 28;
  campo(doc, "Responsável pelo preenchimento", f.responsavel.nome, x0, y, col * 2 - 6);
  campo(doc, "Início", dataHora(f.ficha.iniciadaEm), x0 + col * 2, y, col - 6);
  campo(doc, "Encerramento", dataHora(f.ficha.finalizadaEm), x0 + col * 3, y, col - 6);
  y += 28;
  campo(doc, "Situação", rotuloSituacao(f.situacao, f.resultado), x0, y, col * 2 - 6);
  campo(doc, "Versão do registro", String(f.ficha.versao), x0 + col * 2, y, col - 6);
  campo(doc, "Identificador", f.ficha.id, x0 + col * 3, y, col - 6);
  y += 32;
  doc.y = y;

  if (f.situacao !== "FINALIZADO") {
    doc
      .font("Helvetica-Bold")
      .fontSize(8.5)
      .fillColor("#b35a00")
      .text("DOCUMENTO PRELIMINAR — ficha ainda não encerrada; critérios sem classificação aparecem como PENDENTE.", x0, doc.y, { width: W });
    doc.moveDown(0.5);
  }

  // Corpo
  const colunas: Coluna[] = [
    { titulo: "Nº", largura: 22, alinhar: "center" },
    { titulo: "Critério", largura: 82 },
    { titulo: "Metodologia", largura: 190 },
    { titulo: "Tolerância", largura: 62 },
    { titulo: "Resultado", largura: 62, alinhar: "center" },
    { titulo: "Observações", largura: W - 22 - 82 - 190 - 62 - 62 },
  ];
  tabela(
    doc,
    colunas,
    f.criterios.map((c) => ({
      celulas: [
        String(c.ordem),
        `${c.nome}\n(${c.tipo})`,
        c.metodologia,
        c.tolerancia,
        c.status ? STATUS_LABEL[c.status].toUpperCase() : "PENDENTE",
        [c.medicao ? `Medição: ${c.medicao}` : "", c.observacao ?? ""].filter(Boolean).join("\n"),
      ],
      cores: [undefined, undefined, undefined, undefined, c.status ? STATUS_COR[c.status] : "#b35a00", undefined],
      negrito: [false, true, false, false, true, false],
    })),
  );

  // Rodapé de resumo
  doc.moveDown(0.8);
  if (doc.y > doc.page.height - 170) doc.addPage();
  const yR = doc.y;
  doc.rect(x0, yR, W, 74).lineWidth(0.8).strokeColor(COR.linha).stroke();
  doc.font("Helvetica-Bold").fontSize(9).fillColor(COR.texto).text("RESUMO DOS RESULTADOS", x0 + 8, yR + 7);
  const cw = (W - 16) / 5;
  const itens: [string, number][] = [
    ["Aprovados", f.contagem.aprovados],
    ["Reprovados", f.contagem.reprovados],
    ["Não avaliados", f.contagem.naoAvaliados],
    ["Não aplicáveis", f.contagem.naoAplicaveis],
    ["Pendentes", f.contagem.pendentes],
  ];
  itens.forEach(([r, v], i) => campo(doc, r, String(v), x0 + 8 + cw * i, yR + 22, cw - 4));
  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor(COR.suave)
    .text(
      `Responsável pelo registro: ${f.responsavel.nome}   |   Emitido em: ${dataHora(new Date())}   |   Total de critérios: ${f.contagem.total}`,
      x0 + 8,
      yR + 52,
      { width: W - 16 },
    );
  doc.y = yR + 86;
  doc
    .font("Helvetica")
    .fontSize(7)
    .fillColor(COR.suave)
    .text(
      "A classificação de cada critério foi registrada pelo profissional responsável pela inspeção. Alterações posteriores ao encerramento ficam registradas no histórico de versões da ficha.",
      x0,
      doc.y,
      { width: W },
    );

  rodapePaginas(doc, `FVSBot — ${f.codigo} — ${f.servico.codigo} — Ap. ${f.apartamento.numero}`);
  return paraBuffer(doc);
}

export async function pdfRelatorio(r: Relatorio): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margins: { top: A4.margin, bottom: A4.margin, left: A4.margin, right: A4.margin }, bufferPages: true, info: { Title: `Relatório — ${r.titulo}`, Author: "FVSBot" } });
  const W = doc.page.width - A4.margin * 2;
  const x0 = A4.margin;

  doc.rect(x0, A4.margin, W, 34).fill(COR.marca);
  doc.font("Helvetica-Bold").fontSize(13).fillColor("#ffffff").text("RELATÓRIO CONSOLIDADO DE FVS", x0 + 10, A4.margin + 6);
  doc.font("Helvetica").fontSize(8.5).text(r.titulo, x0 + 10, A4.margin + 21, { width: W - 20 });
  doc.y = A4.margin + 46;
  doc.font("Helvetica").fontSize(8).fillColor(COR.suave).text(`Emitido em ${dataHora(r.geradoEm)}. Valores provenientes do banco de dados no momento da emissão.`, x0);
  doc.moveDown(0.6);

  const i = r.indicadores;
  const secao = (t: string) => {
    if (doc.y > doc.page.height - 120) doc.addPage();
    doc.moveDown(0.6).font("Helvetica-Bold").fontSize(10).fillColor(COR.marca).text(t, x0);
    doc.moveDown(0.3);
  };

  secao("Indicadores (unidade: serviços previstos = apartamentos × serviços)");
  tabela(
    doc,
    [
      { titulo: "Indicador", largura: W - 90 },
      { titulo: "Quantidade", largura: 90, alinhar: "right" },
    ],
    [
      ["Apartamentos no escopo", i.apartamentos],
      ["Serviços previstos", i.servicosPrevistos],
      ["Total de fichas", i.totalFichas],
      ["Serviços não iniciados", i.naoIniciados],
      ["Serviços em andamento", i.emAndamento],
      ["Serviços finalizados", i.finalizados],
      ["Finalizados com reprovação", i.finalizadosComReprovacao],
      ["Finalizados sem reprovação", i.finalizadosSemReprovacao],
      ["Finalizados com itens não avaliados", i.finalizadosComNaoAvaliados],
    ].map(([a, b]) => ({ celulas: [String(a), String(b)] })),
    8.5,
  );

  secao(`Situação por ${r.quebraRotulo.toLowerCase()}`);
  tabela(
    doc,
    [
      { titulo: r.quebraRotulo, largura: W - 5 * 70 },
      { titulo: "Previstos", largura: 70, alinhar: "right" },
      { titulo: "Não iniciados", largura: 70, alinhar: "right" },
      { titulo: "Em andamento", largura: 70, alinhar: "right" },
      { titulo: "Finalizados", largura: 70, alinhar: "right" },
      { titulo: "Com reprovação", largura: 70, alinhar: "right" },
    ],
    r.quebra.map((q) => ({
      celulas: [q.rotulo, q.total, q.naoIniciados, q.emAndamento, q.finalizados, q.comReprovacao].map(String),
    })),
  );

  secao("Critérios com maior frequência de reprovação (unidade: critérios, fichas finalizadas)");
  if (r.ranking.length === 0) doc.font("Helvetica").fontSize(8.5).fillColor(COR.texto).text("Nenhum critério reprovado no escopo.", x0);
  else
    tabela(
      doc,
      [
        { titulo: "Serviço", largura: 80 },
        { titulo: "Critério", largura: W - 80 - 80 },
        { titulo: "Reprovações", largura: 80, alinhar: "right" },
      ],
      r.ranking.map((c) => ({ celulas: [c.servicoCodigo, `${c.ordem}. ${c.nome}`, String(c.reprovados)] })),
    );

  secao("Distribuição dos resultados por critério (unidade: critérios, fichas finalizadas)");
  if (r.porCriterio.length === 0) doc.font("Helvetica").fontSize(8.5).fillColor(COR.texto).text("Nenhuma ficha finalizada no escopo.", x0);
  else
    tabela(
      doc,
      [
        { titulo: "Serviço", largura: 70 },
        { titulo: "Critério", largura: W - 70 - 4 * 62 },
        { titulo: "Aprovados", largura: 62, alinhar: "right" },
        { titulo: "Reprovados", largura: 62, alinhar: "right" },
        { titulo: "Não avaliados", largura: 62, alinhar: "right" },
        { titulo: "Não aplicáveis", largura: 62, alinhar: "right" },
      ],
      r.porCriterio.map((c) => ({
        celulas: [c.servicoCodigo, `${c.ordem}. ${c.nome}`, c.aprovados, c.reprovados, c.naoAvaliados, c.naoAplicaveis].map(String),
      })),
    );

  secao("Detalhamento por apartamento e serviço");
  tabela(
    doc,
    [
      { titulo: "Ap.", largura: 40 },
      { titulo: "Serviço", largura: 150 },
      { titulo: "Ficha", largura: 70 },
      { titulo: "Situação / resultado", largura: 150 },
      { titulo: "Responsável", largura: W - 40 - 150 - 70 - 150 },
    ],
    r.unidades.map((u) => ({
      celulas: [
        u.apartamento.numero,
        `${u.servico.codigo} — ${u.servico.descricao}`,
        u.ficha?.codigo ?? "—",
        rotuloSituacao(u.situacao, u.resultado),
        u.ficha?.responsavel ?? "—",
      ],
    })),
  );

  rodapePaginas(doc, `FVSBot — ${r.titulo}`);
  return paraBuffer(doc);
}

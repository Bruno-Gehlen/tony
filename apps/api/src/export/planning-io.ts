import { parseDateLoose, type PlanningItem, type PlanningPut } from '@tony/shared';
import ExcelJS from 'exceljs';
import { excelDate } from './xlsx.js';

export interface PlanningChange {
  tag: string;
  stage: string;
  field: 'weight' | 'plannedStart' | 'plannedEnd';
  before: string | number | null;
  after: string | number | null;
}

export interface PlanningParseResult {
  payload: PlanningPut;
  changes: PlanningChange[];
  errors: { row: number; message: string }[];
}

const HEADERS = ['Tag', 'Item', 'Etapa', 'Peso', 'Início planejado', 'Fim planejado'];

export async function buildPlanningTemplate(p: PlanningItem[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Planejamento');
  ws.addRow(HEADERS).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  [12, 34, 24, 8, 18, 16].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  ws.getColumn(5).numFmt = 'dd/mm/yyyy';
  ws.getColumn(6).numFmt = 'dd/mm/yyyy';
  for (const it of p) {
    for (const s of it.stages) {
      ws.addRow([it.tag, it.name, s.name, s.weight, excelDate(s.plannedStart), excelDate(s.plannedEnd)]);
    }
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

type Raw = string | number | Date | null;

function cellValue(v: ExcelJS.CellValue): Raw {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string' || typeof v === 'number' || v instanceof Date) return v;
  if (typeof v === 'object') {
    if ('result' in v) return cellValue(v.result as ExcelJS.CellValue);
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
    if ('text' in v) return String(v.text);
  }
  return String(v);
}

/** Separador detectado pela linha de cabeçalho; aspas duplas protegem separadores e quebras de linha. */
function parseCsv(text: string): Raw[][] {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const sep = firstLine.split(';').length > firstLine.split(',').length ? ';' : ',';
  const rows: Raw[][] = [];
  let row: Raw[] = [];
  let cur = '';
  let quoted = false;
  const endCell = () => {
    row.push(cur);
    cur = '';
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) endCell();
    else if (ch === '\n') endRow();
    else if (ch !== '\r') cur += ch;
  }
  if (cur !== '' || row.length) endRow();
  return rows;
}

/** UTF-8 (com ou sem BOM); o CSV padrão do Excel em pt-BR vem em Windows-1252. */
function decodeCsv(buf: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

async function readRows(buf: Buffer, filename: string): Promise<Raw[][]> {
  if (/\.csv$/i.test(filename)) return parseCsv(decodeCsv(buf));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = wb.getWorksheet('Planejamento') ?? wb.worksheets[0];
  if (!ws) return [];
  const rows: Raw[][] = [];
  for (let n = 1; n <= ws.rowCount; n++) {
    const r = ws.getRow(n);
    rows.push([1, 2, 3, 4, 5, 6].map((c) => cellValue(r.getCell(c).value)));
  }
  return rows;
}

const norm = (v: Raw) => String(v ?? '').trim().toLowerCase();
const blank = (v: Raw) => v === null || (typeof v === 'string' && v.trim() === '');

function parseWeight(v: Raw): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

export async function parsePlanningFile(buf: Buffer, filename: string, current: PlanningItem[]): Promise<PlanningParseResult> {
  const rows = await readRows(buf, filename);
  const errors: PlanningParseResult['errors'] = [];
  const changes: PlanningChange[] = [];
  const touched = new Map<string, PlanningPut['items'][number]>();
  const byTag = new Map(current.map((i) => [norm(i.tag), i]));

  for (let idx = 1; idx < rows.length; idx++) {
    const n = idx + 1;
    const [tagRaw, , stageRaw, weightRaw, startRaw, endRaw] = rows[idx]!;
    if (rows[idx]!.every(blank)) continue;
    const fail = (message: string) => errors.push({ row: n, message: `Linha ${n}: ${message}` });
    const tag = String(tagRaw ?? '').trim();
    const item = byTag.get(norm(tagRaw ?? ''));
    if (!item) {
      fail(`item ${tag} não existe neste projeto.`);
      continue;
    }
    const stageName = String(stageRaw ?? '').trim();
    const stage = item.stages.find((s) => norm(s.name) === stageName.toLowerCase());
    if (!stage) {
      fail(`etapa ${stageName} não existe em ${item.tag}.`);
      continue;
    }

    let weight = stage.weight;
    let start = stage.plannedStart;
    let end = stage.plannedEnd;
    let bad = false;
    if (!blank(weightRaw ?? null)) {
      const w = parseWeight(weightRaw!);
      if (w === null || !Number.isInteger(w)) {
        fail('valor inválido em Peso.');
        bad = true;
      } else weight = w;
    }
    const readDate = (raw: Raw | undefined, column: string, fallback: string | null): string | null => {
      if (raw === undefined || blank(raw)) return fallback;
      const d = parseDateLoose(raw as string | number | Date);
      if (d === null) {
        fail(`data inválida em ${column}.`);
        bad = true;
        return fallback;
      }
      return d;
    };
    start = readDate(startRaw, 'Início planejado', stage.plannedStart);
    end = readDate(endRaw, 'Fim planejado', stage.plannedEnd);
    if (bad) continue;

    const push = (field: PlanningChange['field'], before: string | number | null, after: string | number | null) => {
      if (before !== after) changes.push({ tag: item.tag, stage: stage.name, field, before, after });
    };
    push('weight', stage.weight, weight);
    push('plannedStart', stage.plannedStart, start);
    push('plannedEnd', stage.plannedEnd, end);

    let entry = touched.get(item.itemId);
    if (!entry) {
      entry = {
        itemId: item.itemId,
        stages: item.stages.map((s) => ({ stageId: s.stageId, weight: s.weight, plannedStart: s.plannedStart, plannedEnd: s.plannedEnd })),
      };
      touched.set(item.itemId, entry);
    }
    const target = entry.stages.find((s) => s.stageId === stage.stageId)!;
    target.weight = weight;
    target.plannedStart = start;
    target.plannedEnd = end;
  }

  return { payload: { items: [...touched.values()] }, changes, errors };
}

import * as XLSX from "xlsx";
import { DEFAULT_ABSENT_MARKS, type Mapping } from "@/lib/mapping-schema";

export const MAX_EXCEL_BYTES = 5 * 1024 * 1024;

export interface KnownStudent {
  id: string;
  name: string;
  student_no: string | null;
  nickname: string | null;
}

export interface ScoreRow {
  student_id: string;
  subject: string;
  score: number | null;
  absent: boolean;
  row: number;
  sheet: string;
}

export interface ExtractResult {
  rows: ScoreRow[];
  errors: string[];
  warnings: string[];
  requireManual: boolean;
  lowConfidence: boolean;
  detectedSubjects: string[];
}

export function validateExcelBuffer(buffer: Buffer, fileName: string): string | null {
  if (!/\.xlsx$/i.test(fileName)) return "只接受 .xlsx 文件，拒绝 .xlsm/.xls/.csv 等格式";
  if (buffer.length === 0) return "文件为空";
  if (buffer.length > MAX_EXCEL_BYTES) return "文件超过 5 MB 上限";
  if (buffer.subarray(0, 4).toString("binary") !== "PK\x03\x04") return "文件不是有效的 xlsx 压缩包";
  if (buffer.includes(Buffer.from("vbaProject.bin"))) return "检测到宏内容，拒绝 .xlsm 文件";
  return null;
}

function maskLongNumbers(text: string): string {
  return text.replace(/\d{7,}/g, (s) => s.slice(0, 2) + "*".repeat(Math.max(2, s.length - 4)) + s.slice(-2));
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return maskLongNumbers(String(value).replace(/[\r\n\t]+/g, " ").trim()).slice(0, 80);
}

/** 生成喂给 GLM 的结构摘要（仅表头与少量样例行，且长数字脱敏） */
export function buildStructureForAi(buffer: Buffer, fileName: string) {
  const wb = XLSX.read(buffer, { type: "buffer", cellFormula: false, cellHTML: false });
  const hidden = new Set<string>();
  for (const s of wb.Workbook?.Sheets ?? []) {
    if (s.name && (s.Hidden === 1 || s.Hidden === 2)) hidden.add(s.name);
  }
  const sheets = wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: false,
    });
    return {
      name,
      hidden: hidden.has(name),
      totalRows: matrix.length,
      merges: (ws["!merges"] ?? []).length,
      previewRows: matrix.slice(0, 12).map((row) =>
        Array.from({ length: Math.min(row.length, 25) }, (_, i) => cellText(row[i])),
      ),
    };
  });
  return { fileName, sheetCount: sheets.length, hiddenSheets: [...hidden], sheets };
}

function expandMerges(ws: XLSX.WorkSheet, matrix: unknown[][]): unknown[][] {
  for (const range of ws["!merges"] ?? []) {
    const top = matrix[range.s.r]?.[range.s.c];
    if (top === null || top === undefined) continue;
    for (let r = range.s.r; r <= range.e.r; r++) {
      for (let c = range.s.c; c <= range.e.c; c++) {
        if (!matrix[r]) matrix[r] = [];
        if (matrix[r][c] === null || matrix[r][c] === undefined) matrix[r][c] = top;
      }
    }
  }
  return matrix;
}

function normalizeCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  return String(v).replace(/\s+/g, " ").trim();
}

function parseScore(v: unknown, absentMarks: string[]): { score: number | null; absent: boolean; bad: boolean } {
  const raw = normalizeCell(v);
  if (!raw) return { score: null, absent: false, bad: true };
  if (absentMarks.some((m) => m && raw.toLowerCase() === m.toLowerCase())) {
    return { score: null, absent: true, bad: false };
  }
  const num = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(num) || num < -10 || num > 100000) {
    return { score: null, absent: false, bad: true };
  }
  return { score: num, absent: false, bad: false };
}

/** 按 AI（或人工）映射从原始单元格直接读取成绩，不依赖模型转录数字 */
export function extractScoreRows(
  buffer: Buffer,
  mapping: Mapping,
  students: KnownStudent[],
): ExtractResult {
  const wb = XLSX.read(buffer, { type: "buffer", cellFormula: false, cellHTML: false });
  const absentMarks = [...new Set([...DEFAULT_ABSENT_MARKS, ...mapping.absentMarks])];
  const byNo = new Map<string, KnownStudent>();
  const byName = new Map<string, KnownStudent>();
  for (const s of students) {
    if (s.student_no) byNo.set(s.student_no.trim(), s);
    if (s.name) byName.set(s.name.trim(), s);
  }

  const rows: ScoreRow[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const detectedSubjects = new Set<string>();
  const seen = new Set<string>();

  const scoreSheets = mapping.columnMapping.filter((m) => m.role === "scores");
  if (!scoreSheets.length) {
    errors.push("映射中没有 role=scores 的成绩明细 Sheet");
  }

  for (const cm of scoreSheets) {
    const ws = wb.Sheets[cm.sheet];
    if (!ws) {
      errors.push(`找不到 Sheet：${cm.sheet}`);
      continue;
    }
    const matrix = expandMerges(ws, XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: false,
    }));
    const range = mapping.rowRange[cm.sheet];
    const start = Math.max(range?.start ?? cm.headerRow + 1, cm.headerRow + 1);
    const end = Math.min(range?.end ?? matrix.length, matrix.length);

    for (let r = start - 1; r < end; r++) {
      const line = matrix[r] ?? [];
      const no = cm.studentNoCol ? normalizeCell(line[cm.studentNoCol - 1]) : "";
      const name = cm.nameCol ? normalizeCell(line[cm.nameCol - 1]) : "";
      if (!no && !name) continue;
      if (/^(平均|总计|合计|总评|汇总|名次|排名)/.test(name) && !no) continue;

      const student =
        (no ? byNo.get(no) : undefined) ??
        (name ? byName.get(name) : undefined) ??
        (no && /^\d+$/.test(no) ? [...byNo.values()].find((s) => s.student_no?.endsWith(no)) : undefined);
      if (!student) {
        errors.push(`${cm.sheet} 第 ${r + 1} 行：学号/姓名「${no || name}」不在学生名单中，已拒绝该行`);
        continue;
      }
      if (!cm.subjectCols.length) {
        errors.push(`${cm.sheet}：未配置科目列`);
        break;
      }
      let sum = 0;
      let hasValid = false;
      for (const sc of cm.subjectCols) {
        const parsed = parseScore(line[sc.col - 1], absentMarks);
        if (parsed.bad) {
          errors.push(`${cm.sheet} 第 ${r + 1} 行：${sc.subject} 成绩「${normalizeCell(line[sc.col - 1])}」无效，已拒绝该单元格`);
          continue;
        }
        const key = `${student.id}:${sc.subject}`;
        if (seen.has(key)) {
          errors.push(`${cm.sheet} 第 ${r + 1} 行：${student.name} 的 ${sc.subject} 重复，已拒绝该行`);
          continue;
        }
        seen.add(key);
        detectedSubjects.add(sc.subject);
        if (!parsed.absent && parsed.score !== null) {
          sum += parsed.score;
          hasValid = true;
        }
        rows.push({
          student_id: student.id,
          subject: sc.subject,
          score: parsed.score,
          absent: parsed.absent,
          row: r + 1,
          sheet: cm.sheet,
        });
      }
      if (cm.totalCol) {
        const totalParsed = parseScore(line[cm.totalCol - 1], absentMarks);
        if (!totalParsed.bad && !totalParsed.absent && totalParsed.score !== null && hasValid) {
          if (Math.abs(totalParsed.score - sum) > 0.02) {
            warnings.push(
              `${cm.sheet} 第 ${r + 1} 行：${student.name} 总分 ${totalParsed.score} 与科目之和 ${sum} 不一致`,
            );
          }
        }
      }
    }
  }

  const lowConfidence = scoreSheets.some((m) => m.confidence < 0.7 || m.ambiguous);
  return {
    rows,
    errors,
    warnings,
    lowConfidence,
    requireManual: lowConfidence || scoreSheets.some((m) => (!m.studentNoCol && !m.nameCol) || !m.subjectCols.length),
    detectedSubjects: [...detectedSubjects],
  };
}

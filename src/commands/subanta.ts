import pc from 'picocolors';
import { DhatuRepository } from '../data/repo.js';
import { renderSubantaTable, VIBHAKTI_NAMES, VACANA_NAMES } from '../formatters/table.js';
import { formatOutput } from '../formatters/index.js';
import { OutputFormat, ScriptType } from '../types.js';
import { transliterate } from '../translit/index.js';
import { WasmEngine } from '../engine/wasm.js';

export function formatSubanta(
  matrix: Record<string, { eka: string[]; dvi: string[]; bahu: string[] }>,
  stem: string,
  gender: string,
  script: ScriptType,
  format: OutputFormat,
  meta?: string
): string {
  if (format === 'table') {
    return renderSubantaTable(matrix, stem, gender, script, meta);
  }
  const isDeva = script === 'deva';
  const vHeader = isDeva ? 'विभक्तिः' : 'viBaktiH';
  const col1 = isDeva ? VACANA_NAMES[0].deva : VACANA_NAMES[0].slp1;
  const col2 = isDeva ? VACANA_NAMES[1].deva : VACANA_NAMES[1].slp1;
  const col3 = isDeva ? VACANA_NAMES[2].deva : VACANA_NAMES[2].slp1;
  const headers = [vHeader, col1, col2, col3];

  const rows: string[][] = [];
  const transCell = (arr?: string[]) => (arr || []).map(f => transliterate(f, script, /[\u0900-\u097F]/.test(f) ? 'deva' : 'slp1')).join(', ') || '—';

  for (const v of VIBHAKTI_NAMES) {
    const vLabel = isDeva ? v.deva : v.slp1;
    const rowData = matrix[v.key] || { eka: [], dvi: [], bahu: [] };
    const eka = transCell(rowData.eka);
    const dvi = transCell(rowData.dvi);
    const bahu = transCell(rowData.bahu);
    rows.push([vLabel, eka, dvi, bahu]);
  }
  return formatOutput({ headers, rows }, format, () => '');
}

export interface SubantaCommandOptions {
  dhatu?: string;
  krt?: string;
  family?: string;
  gender?: string;
  prefix?: string;
  format?: OutputFormat;
  script?: ScriptType;
  json?: boolean;
}

export function handleSubanta(
  stemArg?: string,
  genderArg?: string,
  options: SubantaCommandOptions = {}
): void {
  const format: OutputFormat = options.json ? 'json' : (options.format || 'table');
  const script: ScriptType = options.script || 'slp1';

  let stem = stemArg ? stemArg.trim() : '';
  let gender = (genderArg || options.gender || 'm').toLowerCase();

  // Normalize gender token (m/pu, f/strI, n/napuM)
  if (gender === 'pu' || gender === 'pullinga' || gender === 'masculine') gender = 'm';
  if (gender === 'strI' || gender === 'stri' || gender === 'strilinga' || gender === 'feminine') gender = 'f';
  if (gender === 'napuM' || gender === 'napumsaka' || gender === 'neuter') gender = 'n';

  // If dhatu + krt participle requested
  if (options.dhatu) {
    const entry = DhatuRepository.getDhatu(options.dhatu);
    if (!entry) {
      console.error(pc.red(`Error: Dhatu not found: "${options.dhatu}"`));
      process.exit(1);
    }

    const fixture = DhatuRepository.getSubantaFixture(options.dhatu);
    const krtName = options.krt ? transliterate(options.krt, 'slp1').toLowerCase() : 'satf';
    let family = (options.family || 'krut').toLowerCase();
    if (family === 'shuddha') family = 'krut';
    else if (!family.endsWith('_krut') && family !== 'krut') family = `${family}_krut`;
    const prefix = options.prefix ? transliterate(options.prefix, 'deva') : null;

    let subantaEntry: any = null;
    if (fixture) {
      const pfxObj: any = prefix ? (fixture.upasarga?.[prefix] || fixture.upasarga?.[transliterate(prefix, 'slp1')]) : null;
      const list = pfxObj ? (pfxObj.tabs?.[family] || pfxObj[family] || []) : (fixture.base?.[family] || []);
      subantaEntry = list.find((e: any) =>
        transliterate(e.pratyaya, 'slp1').toLowerCase() === krtName &&
        (gender === 'm' ? e.gender === 'pu' : gender === 'f' ? e.gender === 'strI' : e.gender === 'napuM')
      );
    }

    if (subantaEntry && subantaEntry.table) {
      // Use exact verified subanta table
      if (format === 'json') {
        console.log(JSON.stringify(subantaEntry, null, 2));
        return;
      }
      const famMeta = family !== 'krut' ? ` · ${family}` : '';
      console.log(formatSubanta(subantaEntry.table, subantaEntry.pratipadika, gender, script, format, `${options.dhatu} · ${subantaEntry.pratyaya}${famMeta}`));
      return;
    }

    // Derive prefixed krt stem live via WASM when no fixture covers it
    if (prefix) {
      const engineFamily = family === 'krut' ? 'shuddha' : family.replace(/_krut$/, '');
      const engineCat = WasmEngine.engineCategory(engineFamily, 'krut');
      const slp1Dhatu = entry.info.find(i => i.name === 'OpadeSikasvarUpam')?.value || entry.id;
      const note = entry.info.find(i => i.name === 'DAturUpanandinIwippaRI')?.value || '';
      const participles = entry.participles[family] || {};
      let matchedPrat = krtName;
      const upstreamDeva: Array<{ base: string; m: string; f: string; n: string }> = [];
      for (const [p, val] of Object.entries(participles)) {
        if (transliterate(p, 'slp1').toLowerCase() === krtName) {
          matchedPrat = p;
          const items = Array.isArray(val) ? val : [val];
          for (const item of items) {
            const obj = typeof item === 'string'
              ? { base: item.split(',')[0] || '', m: item.split(',')[1] || '', f: item.split(',')[2] || '', n: item.split(',')[3] || '' }
              : { base: item?.base || '', m: item?.m || '', f: item?.f || '', n: item?.n || '' };
            upstreamDeva.push({
              base: obj.base ? transliterate(obj.base, 'deva', 'slp1') : '',
              m: obj.m ? transliterate(obj.m, 'deva', 'slp1') : '',
              f: obj.f ? transliterate(obj.f, 'deva', 'slp1') : '',
              n: obj.n ? transliterate(obj.n, 'deva', 'slp1') : '',
            });
          }
          break;
        }
      }
      const derived = WasmEngine.derivePrefixedKrut(
        prefix,
        entry.id,
        engineFamily,
        transliterate(matchedPrat, 'deva', 'slp1'),
        upstreamDeva,
        slp1Dhatu,
        engineCat,
        note,
        ''
      );
      if (derived.length > 0 && derived[0].base) {
        stem = transliterate(derived[0].base.split('/')[0].trim(), 'slp1', 'deva');
      }
    }

    // Fallback: look up unprefixed participle stem in dhatu.participles
    if (!stem) {
      const participles = entry.participles[family] || {};
      for (const [p, val] of Object.entries(participles)) {
        if (transliterate(p, 'slp1').toLowerCase() === krtName) {
          if (typeof val === 'string') {
            const parts = val.split(',');
            stem = gender === 'm' ? (parts[1] || parts[0]) : gender === 'f' ? (parts[2] || parts[0]) : (parts[3] || parts[0]);
          } else if (val && typeof val === 'object') {
            stem = gender === 'm' ? (val.m || val.base) : gender === 'f' ? (val.f || val.base) : (val.n || val.base);
          }
          break;
        }
      }
    }
  }

  if (!stem) {
    console.error(pc.red('Error: Please provide a nominal stem (e.g. `dhatugen subanta rAma m`) or specify `--dhatu <id> --krt <pratyaya>`.'));
    process.exit(1);
  }

  // Generate subanta table using WASM Engine
  const res = WasmEngine.subantaTable(stem, gender);
  if (!res.ok || res.tables.length === 0) {
    console.error(pc.red(`Error: Unable to generate subanta declension for stem "${stem}" (${gender}): ${res.error || 'Unknown error'}`));
    process.exit(1);
  }

  const tableData = res.tables[0];

  // Convert cells into slot matrix
  const matrix: Record<string, { eka: string[]; dvi: string[]; bahu: string[] }> = {
    praTamA: { eka: [], dvi: [], bahu: [] },
    dvitIyA: { eka: [], dvi: [], bahu: [] },
    tFtIyA: { eka: [], dvi: [], bahu: [] },
    caturTI: { eka: [], dvi: [], bahu: [] },
    paYcamI: { eka: [], dvi: [], bahu: [] },
    zazWI: { eka: [], dvi: [], bahu: [] },
    saptamI: { eka: [], dvi: [], bahu: [] },
    sambodana: { eka: [], dvi: [], bahu: [] },
  };

  for (const cell of tableData.cells) {
    let vibhKey = cell.vibhakti as string;
    if (vibhKey === 'prathamA') vibhKey = 'praTamA';
    if (vibhKey === 'tftIyA') vibhKey = 'tFtIyA';
    if (vibhKey === 'paJcamI') vibhKey = 'paYcamI';
    if (vibhKey === 'sambodhana') vibhKey = 'sambodana';

    let vacKey: 'eka' | 'dvi' | 'bahu' = 'eka';
    if (cell.vacana.startsWith('dvi')) vacKey = 'dvi';
    else if (cell.vacana.startsWith('bahu')) vacKey = 'bahu';

    if (matrix[vibhKey]) {
      matrix[vibhKey][vacKey] = cell.forms;
    }
  }

  if (format === 'json') {
    console.log(JSON.stringify({ stem, gender, table: matrix }, null, 2));
    return;
  }

  console.log(formatSubanta(matrix, stem, gender, script, format));
}

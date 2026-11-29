import pc from 'picocolors';
import { DhatuRepository } from '../data/repo.js';
import { renderKrutTable } from '../formatters/table.js';
import { formatOutput } from '../formatters/index.js';
import { OutputFormat, ScriptType, KrutFamily } from '../types.js';
import { transliterate } from '../translit/index.js';
import { WasmEngine } from '../engine/wasm.js';

export interface KrutCommandOptions {
  family?: string;
  pratyaya?: string;
  prefix?: string;
  format?: OutputFormat;
  script?: ScriptType;
  json?: boolean;
}

function toSlp1Cell(val: string): string {
  if (!val) return '';
  return val
    .split('/')
    .map(part => {
      const t = part.trim();
      return t ? transliterate(t, 'slp1', 'deva') : '';
    })
    .filter(Boolean)
    .join('/');
}

function normalizeUpstreamItems(val: any): Array<{ base: string; m: string; f: string; n: string }> {
  const items = Array.isArray(val) ? val : [val];
  const out: Array<{ base: string; m: string; f: string; n: string }> = [];
  for (const item of items) {
    if (typeof item === 'string') {
      const parts = item.split(',');
      out.push({ base: parts[0] || '', m: parts[1] || '', f: parts[2] || '', n: parts[3] || '' });
    } else if (item && typeof item === 'object') {
      out.push({ base: item.base || '', m: item.m || '', f: item.f || '', n: item.n || '' });
    }
  }
  return out;
}

export function handleKrut(dhatuIdOrName: string, options: KrutCommandOptions): void {
  const format: OutputFormat = options.json ? 'json' : (options.format || 'table');
  const script: ScriptType = options.script || 'slp1';
  const rawFamily = (options.family?.toLowerCase() || 'shuddha').replace(/_krut$/, '');
  const engineFamily = rawFamily === 'krut' ? 'shuddha' : rawFamily;
  const family = engineFamily === 'shuddha' ? 'krut' : `${engineFamily}_krut`;

  const pratyayaFilter = options.pratyaya ? transliterate(options.pratyaya, 'slp1').toLowerCase() : null;
  const prefix = options.prefix ? options.prefix.trim() : null;

  const entry = DhatuRepository.getDhatu(dhatuIdOrName);
  if (!entry) {
    console.error(pc.red(`Error: Dhatu not found: "${dhatuIdOrName}"`));
    process.exit(1);
  }

  const participlesMap = entry.participles[family] || {};
  const rows: Array<{ pratyaya: string; base: string; m: string; f: string; n: string }> = [];

  if (prefix) {
    const prefixDeva = transliterate(prefix, 'deva');
    const prefixSlp1 = transliterate(prefix, 'slp1');
    const pfxEntry =
      entry.upasarga_forms?.[prefix] ||
      entry.upasarga_forms?.[prefixSlp1] ||
      entry.upasarga_forms?.[prefixDeva];
    const pfxParticiples: Record<string, any> = pfxEntry?.participles?.[family] || {};
    const engineCat = WasmEngine.engineCategory(engineFamily, 'krut');
    const slp1Dhatu = entry.info.find(i => i.name === 'OpadeSikasvarUpam')?.value || entry.id;
    const note = entry.info.find(i => i.name === 'DAturUpanandinIwippaRI')?.value || '';

    const krtKeys = new Set<string>([
      ...Object.keys(participlesMap),
      ...Object.keys(pfxParticiples),
      'lyap',
    ]);

    for (const prat of krtKeys) {
      const pratSlp1Lower = transliterate(prat, 'slp1').toLowerCase();
      if (pratSlp1Lower === 'ktva') continue; // क्त्वा becomes ल्यप् with an upasarga
      if (pratyayaFilter && pratSlp1Lower !== pratyayaFilter) continue;

      const baseItems = participlesMap[prat] ? normalizeUpstreamItems(participlesMap[prat]) : [];
      const upstreamDeva = baseItems.map(r => ({
        base: r.base ? transliterate(r.base, 'deva', 'slp1') : '',
        m: r.m ? transliterate(r.m, 'deva', 'slp1') : '',
        f: r.f ? transliterate(r.f, 'deva', 'slp1') : '',
        n: r.n ? transliterate(r.n, 'deva', 'slp1') : '',
      }));
      const krtDeva = transliterate(prat, 'deva', 'slp1');

      const derived = WasmEngine.derivePrefixedKrut(
        prefixDeva,
        entry.id,
        engineFamily,
        krtDeva,
        upstreamDeva,
        slp1Dhatu,
        engineCat,
        note,
        ''
      );

      if (derived.length > 0) {
        const filled = {
          m: baseItems.length === 0 || baseItems.some(r => r.m.trim() !== ''),
          f: baseItems.length === 0 || baseItems.some(r => r.f.trim() !== ''),
          n: baseItems.length === 0 || baseItems.some(r => r.n.trim() !== ''),
        };
        for (const dr of derived) {
          rows.push({
            pratyaya: prat,
            base: toSlp1Cell(dr.base),
            m: filled.m ? toSlp1Cell(dr.m) : '',
            f: filled.f ? toSlp1Cell(dr.f) : '',
            n: filled.n ? toSlp1Cell(dr.n) : '',
          });
        }
        continue;
      }

      if (pfxParticiples[prat]) {
        for (const pr of normalizeUpstreamItems(pfxParticiples[prat])) {
          rows.push({ pratyaya: prat, ...pr });
        }
        continue;
      }

      for (let i = 0; i < upstreamDeva.length; i++) {
        const fallback = WasmEngine.prefixedKrutRow(
          prefixDeva,
          krtDeva,
          upstreamDeva,
          i,
          slp1Dhatu,
          engineCat,
          note,
          ''
        );
        if (fallback) {
          rows.push({
            pratyaya: prat,
            base: toSlp1Cell(fallback.base),
            m: toSlp1Cell(fallback.m),
            f: toSlp1Cell(fallback.f),
            n: toSlp1Cell(fallback.n),
          });
        }
      }
    }
  } else {
    for (const [prat, val] of Object.entries(participlesMap)) {
      if (pratyayaFilter && transliterate(prat, 'slp1').toLowerCase() !== pratyayaFilter) {
        continue;
      }
      for (const item of normalizeUpstreamItems(val)) {
        rows.push({ pratyaya: prat, ...item });
      }
    }
  }

  if (rows.length === 0) {
    console.error(pc.yellow(`No krdanta participles found for family: ${family}${pratyayaFilter ? `, pratyaya: ${pratyayaFilter}` : ''}`));
    return;
  }

  if (format === 'json') {
    const raw = {
      dhatu: entry.id,
      family,
      participles: rows.map(r => ({
        pratyaya: transliterate(r.pratyaya, script),
        base: transliterate(r.base, script),
        m: transliterate(r.m, script),
        f: transliterate(r.f, script),
        n: transliterate(r.n, script),
      })),
    };
    console.log(JSON.stringify(raw, null, 2));
    return;
  }

  const headers = ['Pratyaya', 'Base Stem', 'Masculine (m)', 'Feminine (f)', 'Neuter (n)'];
  const tableRows = rows.map(r => [
    transliterate(r.pratyaya, script, 'slp1'),
    transliterate(r.base, script, 'slp1'),
    transliterate(r.m, script, 'slp1'),
    transliterate(r.f, script, 'slp1'),
    transliterate(r.n, script, 'slp1'),
  ]);

  const output = formatOutput(
    { headers, rows: tableRows, raw: rows },
    format,
    () => renderKrutTable(rows, entry.id, family, script)
  );

  console.log(output);
}

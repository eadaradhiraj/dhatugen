import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { setFlagsFromString } from 'v8';
import path from 'path';

import { transliterate } from '../translit/index.js';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Path of vendor wasm bundle
const wasmPath = path.resolve(__dirname, '../../vendor/pkg-node/dhaturupa_wasm.js');

/**
 * V8 dynamic tier-up (Liftoff -> TurboFan background recompile of the 1.2MB
 * engine) adds ~230ms of trailing background work after the FIRST engine call,
 * which delays process exit and breaks the <150ms cold CLI budget (measured:
 * one subantaAnalyze costs 12ms but wall time 248ms; both tier-up flags
 * together remove the trailer, wall 51ms). Per-call engine costs are tiny
 * (<=15ms), so the engine runs Liftoff-only. Each flag alone still schedules a
 * background compile; both are required.
 */
let _rawWasm: any = null;
function rawWasm(): any {
  if (_rawWasm === null) {
    setFlagsFromString('--no-wasm-tier-up');
    setFlagsFromString('--no-wasm-dynamic-tiering');
    _rawWasm = require(wasmPath);
  }
  return _rawWasm;
}

export interface WasmSubantaCell {
  forms: string[];
  vacana: 'ekavacanam' | 'dvivacana' | 'dvivacanam' | 'bahuvacana' | 'bahuvacanam';
  vibhakti: 'prathamA' | 'dvitIyA' | 'tftIyA' | 'caturTI' | 'paJcamI' | 'zazWI' | 'saptamI' | 'sambodhana';
}

export interface WasmSubantaTable {
  class: string;
  linga: string;
  stem: string;
  cells: WasmSubantaCell[];
}

export interface WasmSubantaResponse {
  ok: boolean;
  tables: WasmSubantaTable[];
  error?: string;
}

export interface WasmSubantaAnalysis {
  class: string;
  linga: string;
  stem: string;
  vacana: string;
  vibhakti: string;
}

export interface WasmSubantaAnalyzeResponse {
  ok: boolean;
  word: string;
  analyses: WasmSubantaAnalysis[];
  tables: WasmSubantaTable[];
  error?: string;
}

export interface WasmCandidate {
  dhatu: string;
  scheme: string;
}

export interface WasmCandidatesResponse {
  ok: boolean;
  candidates?: WasmCandidate[];
  error?: string;
}

export class WasmEngine {
  /**
   * FNV-1a shard of a form (mirroring revindex::shard_of)
   */
  static indexShard(form: string, shards: number = 256): { ok: boolean; shard?: number; error?: string } {
    try {
      const res = rawWasm().index_shard(form, shards);
      return JSON.parse(res);
    } catch (e: any) {
      return { ok: false, error: e.message };
    }
  }
  static engineStamp(): string {
    return rawWasm().engine_stamp();
  }

  /**
   * Search-box candidate readings for query (Devanagari candidates)
   */
  static queryCandidates(query: string): WasmCandidatesResponse {
    try {
      const res = rawWasm().query_candidates(query);
      const parsed = JSON.parse(res);
      if (parsed && parsed.ok) return parsed;

      // If query was SLP1, convert to Devanagari first
      const deva = transliterate(query, 'deva', 'slp1');
      const retry = rawWasm().query_candidates(deva);
      return JSON.parse(retry);
    } catch (e: any) {
      return { ok: false, error: e.message };
    }
  }

  /**
   * Convert query to Devanagari using WASM portal rule
   */
  static toDevanagari(query: string): { ok: boolean; deva?: string; error?: string } {
    try {
      const res = rawWasm().to_devanagari(query);
      return JSON.parse(res);
    } catch (e: any) {
      return { ok: false, error: e.message };
    }
  }

  /**
   * Generate 24-slot subanta declension table for a stem and gender (m, f, n)
   */
  static subantaTable(stem: string, linga: string): WasmSubantaResponse {
    try {
      const res = rawWasm().subanta_table(stem, linga);
      return JSON.parse(res);
    } catch (e: any) {
      return { ok: false, tables: [], error: e.message };
    }
  }

  /**
   * Reverse-analyze an inflected subanta form into possible stem, linga, vibhakti, and vacana
   */
  static subantaAnalyze(word: string): WasmSubantaAnalyzeResponse {
    try {
      const res = rawWasm().subanta_analyze(word);
      return JSON.parse(res);
    } catch (e: any) {
      return { ok: false, word, analyses: [], tables: [], error: e.message };
    }
  }

  /**
   * Derive prefixed surface forms for a stack + base form
   */
  static prefixedForms(stack: string, base: string): string[] {
    try {
      const res = rawWasm().prefixed_forms(stack, base);
      const parsed = JSON.parse(res);
      if (parsed && Array.isArray(parsed.forms)) {
        return parsed.forms;
      }
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  /**
   * Batch prefixing for an array of base forms under an upasarga stack
   */
  static prefixedTable(stack: string, forms: string[]): string[][] {
    try {
      const res = rawWasm().prefixed_table(stack, JSON.stringify(forms));
      const parsed = JSON.parse(res);
      if (parsed && Array.isArray(parsed.tables)) {
        return parsed.tables;
      }
      return Array.isArray(parsed) ? parsed : forms.map(() => []);
    } catch {
      return forms.map(() => []);
    }
  }

  /**
   * Context-aware batch prefixing
   */
  static prefixedTableCtx(
    stack: string,
    forms: string[],
    slp1Dhatu: string,
    engineCategory: string,
    dhatuNote: string
  ): string[][] {
    try {
      const res = rawWasm().prefixed_table_ctx(
        stack,
        JSON.stringify(forms),
        slp1Dhatu,
        engineCategory,
        dhatuNote
      );
      const parsed = JSON.parse(res);
      if (parsed && Array.isArray(parsed.tables)) {
        return parsed.tables;
      }
      return Array.isArray(parsed) ? parsed : forms.map(() => []);
    } catch {
      return forms.map(() => []);
    }
  }

  /**
   * Krdanta subanta declension for a specific krt participle
   */
  static krtSubanta(family: string, krt: string, field: string, value: string, baseindex: string): WasmSubantaResponse {
    try {
      const res = rawWasm().krt_subanta(family, krt, field, value, baseindex);
      return JSON.parse(res);
    } catch (e: any) {
      return { ok: false, tables: [], error: e.message };
    }
  }

  /** Load one sharded index payload under cache key `key`. */
  static indexLoadKey(key: string, jsonText: string): boolean {
    try {
      const res = JSON.parse(rawWasm().index_load_key(key, jsonText));
      return Boolean(res && res.ok);
    } catch {
      return false;
    }
  }

  /** Unroll Pāṇinian नञ् negation (अ-/अन्-) candidates for fallback lookup. */
  static nanjCandidates(query: string): Array<{ prefix: string; base: string }> {
    try {
      const res = JSON.parse(rawWasm().nanj_candidates(query));
      if (res && res.ok && Array.isArray(res.candidates)) return res.candidates;
      const deva = transliterate(query, 'deva', 'slp1');
      const retry = JSON.parse(rawWasm().nanj_candidates(deva));
      return retry && retry.ok && Array.isArray(retry.candidates) ? retry.candidates : [];
    } catch {
      return [];
    }
  }

  /** Initialize upasarga surface splitter map from stack list. */
  static splitInit(stacks: string[]): boolean {
    try {
      const res = JSON.parse(rawWasm().split_init(JSON.stringify(stacks)));
      return Boolean(res && res.ok);
    } catch {
      return false;
    }
  }

  /** Generate candidate (stack, base, shard) splits for a prefixed form. */
  static splitQuery(query: string, shards: number = 256): Array<{ stack: string; base: string; shard: number }> {
    try {
      const res = JSON.parse(rawWasm().split_query(query, shards));
      return res && res.ok && Array.isArray(res.splits) ? res.splits : [];
    } catch {
      return [];
    }
  }

  /** Soundness-verify one (stack, base) split against loaded shards. */
  static verifySplit(query: string, stack: string, base: string): any[] {
    try {
      const res = JSON.parse(rawWasm().verify_split(query, stack, base));
      return res && res.ok && Array.isArray(res.hits) ? res.hits : [];
    } catch {
      return [];
    }
  }

  /** Map display family + table ('ting' | 'krut') to engine category string. */
  static engineCategory(family: string, table: 'ting' | 'krut'): string {
    try {
      const res = JSON.parse(rawWasm().engine_category(family, table));
      return res && res.ok && res.category ? res.category : (table === 'krut' ? 'krut' : 'ting');
    } catch {
      return table === 'krut' ? 'krut' : 'ting';
    }
  }

  /** Derive prefixed krdanta rows ({base, m, f, n} in Devanagari). */
  static derivePrefixedKrut(
    stack: string,
    baseindex: string,
    family: string,
    krtDeva: string,
    upstreamRowsDeva: Array<{ base: string; m: string; f: string; n: string }>,
    slp1Dhatu: string,
    category: string,
    note: string = '',
    pinnedCell: string = ''
  ): Array<{ base: string; m: string; f: string; n: string }> {
    try {
      const res = JSON.parse(
        rawWasm().derive_prefixed_krut(
          stack,
          baseindex,
          family,
          krtDeva,
          JSON.stringify(upstreamRowsDeva),
          slp1Dhatu,
          category,
          note,
          pinnedCell
        )
      );
      return res && res.ok && Array.isArray(res.rows) ? res.rows : [];
    } catch {
      return [];
    }
  }

  /** Fallback cell-level krdanta prefixing for one upstream row (Devanagari). */
  static prefixedKrutRow(
    stack: string,
    krtDeva: string,
    upstreamRowsDeva: Array<{ base: string; m: string; f: string; n: string }>,
    rowIndex: number,
    slp1Dhatu: string,
    category: string,
    note: string = '',
    pinnedCell: string = ''
  ): { base: string; m: string; f: string; n: string } | null {
    try {
      const res = JSON.parse(
        rawWasm().prefixed_krut_row(
          stack,
          krtDeva,
          JSON.stringify(upstreamRowsDeva),
          rowIndex,
          slp1Dhatu,
          category,
          note,
          pinnedCell
        )
      );
      if (!(res && res.ok && res.row)) return null;
      const cell = (v: unknown) => (Array.isArray(v) && v.length ? v.join('/') : '');
      return {
        base: cell(res.row.base),
        m: cell(res.row.m),
        f: cell(res.row.f),
        n: cell(res.row.n),
      };
    } catch {
      return null;
    }
  }
}

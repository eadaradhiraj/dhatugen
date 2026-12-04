import { describe, it, expect } from 'vitest';
import { WasmEngine } from '../../src/engine/wasm.js';

describe('WASM Engine Bindings', () => {
  it('returns valid engine stamp', () => {
    const stamp = WasmEngine.engineStamp();
    expect(stamp).toBeDefined();
    expect(stamp.length).toBeGreaterThan(0);
  });

  it('generates subanta table for rAma (m)', () => {
    const res = WasmEngine.subantaTable('rAma', 'm');
    expect(res.ok).toBe(true);
    expect(res.tables.length).toBeGreaterThan(0);
    const table = res.tables[0];
    expect(table.stem).toBe('राम');
    expect(table.cells.length).toBe(24);
    // Prathama ekavacana should be रामः
    expect(table.cells[0].forms).toContain('रामः');
  });

  it('analyzes inflected subanta form', () => {
    const res = WasmEngine.subantaAnalyze('रामेण');
    expect(res.ok).toBe(true);
    expect(res.analyses.length).toBeGreaterThan(0);
    const hasRamaInst = res.analyses.some(a => a.stem === 'राम' && a.vibhakti === 'tftIyA');
    expect(hasRamaInst).toBe(true);
  });

  it('derives prefixed surface forms', () => {
    const forms = WasmEngine.prefixedForms('प्र', 'भवति');
    expect(forms).toContain('प्रभवति');
  });

  it('analyzes pausa consonant stems (परिव्राट्/वाक्), नञ् negations, and HK lRT', () => {
    const res = WasmEngine.subantaAnalyze('परिव्राट्');
    expect(res.ok).toBe(true);
    expect(res.analyses.some(a => a.stem === 'परिव्राज्' && a.class === 'jas-m')).toBe(true);
    expect(res.tables.some(t => t.stem === 'परिव्राज्' && t.class === 'jas-m')).toBe(true);

    const nanj = WasmEngine.nanjCandidates('अप्रतिजिघृक्षुः');
    expect(nanj.some(c => c.prefix === 'अ' && c.base === 'प्रतिजिघृक्षुः')).toBe(true);

    const qc: any = WasmEngine.queryCandidates('lRT');
    expect(qc.deva).toContain('लृट्');
  });

  it('derives prefixed krdantas live via derivePrefixedKrut', () => {
    expect(WasmEngine.engineCategory('shuddha', 'krut')).toBe('krut');
    const satf = WasmEngine.derivePrefixedKrut(
      'प्र',
      '01.0001',
      'shuddha',
      'शतृ',
      [{ base: 'भवत्', m: 'भवन्', f: 'भवन्ती', n: 'भवत्' }],
      'BU',
      'krut',
      '',
      ''
    );
    expect(satf.some(r => r.m.includes('प्रभवन्'))).toBe(true);

    const lyap = WasmEngine.derivePrefixedKrut('अपि', '01.0001', 'shuddha', 'ल्यप्', [], 'BU', 'krut', '', '');
    expect(lyap.some(r => r.base === 'अपिभूय')).toBe(true);
  });

  it('splits retroflex satva upasarga forms (अभिष्टुवन्तः -> अभि + स्तुवन्तः)', () => {
    expect(WasmEngine.splitInit(['अभि', 'प्र', 'परि', 'सम्'])).toBe(true);
    const splits = WasmEngine.splitQuery('अभिष्टुवन्तः', 256);
    expect(splits.some(s => s.stack === 'अभि' && s.base === 'स्तुवन्तः')).toBe(true);

    const sutSplits = WasmEngine.splitQuery('परिष्करोति', 256);
    expect(sutSplits.some(s => s.stack === 'परि' && s.base === 'करोति')).toBe(true);

    const augSplits = WasmEngine.splitQuery('अभ्यषेधत्', 256);
    expect(augSplits.some(s => s.stack === 'अभि' && s.base === 'असेधत्')).toBe(true);
  });

  it('enforces 8.3.68 vs 8.3.65 gating on अवष्टुब्धः and ranks a-m first', () => {
    expect(WasmEngine.splitInit(['अव', 'वि'])).toBe(true);
    const krtShard = JSON.stringify({
      v: 1,
      forms: {
        'स्तुब्धः': [
          ['01.0460', 'k', 'shuddha', 'क्त', 0, 'm'],
          ['09.0008', 'k', 'shuddha', 'क्त', 0, 'm'],
        ],
        'स्तब्धः': [['09.0007', 'k', 'shuddha', 'क्त', 0, 'm']],
      },
    });
    expect(WasmEngine.indexLoadKey('test_ava_st', krtShard)).toBe(true);
    expect(WasmEngine.verifySplit('अवष्टुब्धः', 'अव', 'स्तुब्धः')).toHaveLength(0);
    expect(WasmEngine.verifySplit('अवष्टब्धः', 'अव', 'स्तब्धः').some(h => h.baseindex === '09.0007')).toBe(true);
    expect(WasmEngine.verifySplit('विष्टुब्धः', 'वि', 'स्तुब्धः').some(h => h.baseindex === '01.0460')).toBe(true);

    const an = WasmEngine.subantaAnalyze('अवष्टुब्धः');
    expect(an.ok).toBe(true);
    expect(an.analyses[0].stem).toBe('अवष्टुब्ध');
    expect(an.analyses[0].class).toBe('a-m');
  });
});

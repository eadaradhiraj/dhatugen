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
});

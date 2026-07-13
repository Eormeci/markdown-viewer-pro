import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../src/renderer';

describe('renderMarkdown', () => {
  it('başlık ağacını, benzersiz kimlikleri ve kaynak satırlarını üretir', () => {
    const result = renderMarkdown('# Merhaba Dünya\n\n## Bölüm\n\n## Bölüm');

    expect(result.outline).toEqual([
      { id: 'merhaba-dunya', level: 1, line: 1, text: 'Merhaba Dünya' },
      { id: 'bolum', level: 2, line: 3, text: 'Bölüm' },
      { id: 'bolum-2', level: 2, line: 5, text: 'Bölüm' },
    ]);
    expect(result.html).toContain('id="merhaba-dunya"');
    expect(result.html).toContain('data-source-line="3"');
  });

  it('zararlı HTML ve olay işleyicilerini temizler', () => {
    const result = renderMarkdown([
      '<script>alert(1)</script>',
      '<img src="javascript:alert(1)" onerror="alert(2)">',
      '<a href="https://example.com" onclick="alert(3)">güvenli bağlantı</a>',
    ].join('\n'));

    expect(result.html).not.toContain('<script');
    expect(result.html).not.toContain('javascript:');
    expect(result.html).not.toContain('onerror');
    expect(result.html).not.toContain('onclick');
    expect(result.html).toContain('rel="noopener noreferrer"');
  });

  it('görev kutularını etkileşimli ve kaynak satırıyla render eder', () => {
    const result = renderMarkdown('- [ ] yapılacak\n- [x] tamamlandı');

    expect(result.html).toContain('task-list-item-checkbox');
    expect(result.html).toContain('data-source-line="1"');
    expect(result.html).toContain('checked');
    expect(result.html).not.toContain('disabled');
  });

  it('kod bloklarını vurgular ve bilinmeyen kodu güvenli biçimde kaçırır', () => {
    const highlighted = renderMarkdown('```js\nconst answer = 42;\n```');
    const escaped = renderMarkdown('```unknown\n<script>bad()</script>\n```');

    expect(highlighted.html).toContain('data-language="js"');
    expect(highlighted.html).toContain('hljs-keyword');
    expect(escaped.html).not.toContain('<script>');
    expect(escaped.html).toContain('&lt;script&gt;');
  });

  it('ASCII/Unicode diyagramlarını tanır ve hizalama boşluklarını korur', () => {
    const diagram = [
      '```',
      '[Frontend]                    [Client]',
      '    │  sendSync()                 │',
      '    ├────────────────────────────>│',
      '```',
    ].join('\n');
    const result = renderMarkdown(diagram);

    expect(result.html).toContain('data-diagram="true"');
    expect(result.html).toContain('[Frontend]                    [Client]');
    expect(result.html).toContain('├────────────────────────────&gt;│');
  });

  it('yakın sequence diagram sütunlarını aynı dikey eksene toplar', () => {
    const diagram = [
      '```',
      '[DynamoSection]                  [DynamoBuilder]                  [StrategyFactory]',
      '    │  buildArgs({dynamo, model, isAggregated})                            │',
      '    ├──────────────────────────────────>│                                 │',
      '    │                                   │  version yoksa dynamo.aiVersion  │',
      '    │                                   │  getStrategy(version) ──────────>│',
      '    │                                   │     semver.satisfies ile         │',
      '    │                                   │     [V071,V07,V061,V06] içinden   │',
      '    │                                   │<── uygun V0xStrategy              │',
      '    │                                   │  strategy.buildCommand(...)       │',
      '    │                                   │  pushWorker: --{prefix}.{opt}=... │',
      '    │                                   │  + ServiceArgs.workers/gpu        │',
      '    │                                   │  (aggregated → prefill atlanır)   │',
      '    │  <── docker run komut argümanları  │                                 │',
      '```',
    ].join('\n');
    const result = renderMarkdown(diagram);
    const code = /<code>([\s\S]*?)<\/code>/u.exec(result.html)?.[1]
      .replaceAll('&gt;', '>')
      .replaceAll('&lt;', '<')
      .replaceAll('&amp;', '&') ?? '';
    const bodyLines = code.split('\n').slice(1).filter(Boolean);
    const rightColumns = bodyLines.map((line) => line.lastIndexOf('│'));

    expect(new Set(rightColumns).size).toBe(1);
    expect(rightColumns[0]).toBe(76);
    expect(bodyLines.at(-1)?.indexOf('│', 5)).toBe(40);
  });

  it('yerel görsel çözücüsünü ve okuma istatistiklerini kullanır', () => {
    const result = renderMarkdown('![örnek](./resim.png) Bir iki üç dört', {
      resolveImage: (source) => `https://safe.local/${source.replace('./', '')}`,
      wordsPerMinute: 2,
    });

    expect(result.html).toContain('src="https://safe.local/resim.png"');
    expect(result.stats.words).toBeGreaterThanOrEqual(5);
    expect(result.stats.readingMinutes).toBeGreaterThanOrEqual(3);
  });
});

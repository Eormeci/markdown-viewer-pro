import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const manifest = JSON.parse(
  readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'),
) as {
  contributes: {
    configuration: {
      properties: Record<string, { enum?: string[] }>;
    };
  };
};
const styles = readFileSync(resolve(process.cwd(), 'media/styles.css'), 'utf8');
const themes = ['paper', 'sepia', 'cloud', 'mint', 'rose', 'night'];

describe('önizleme temaları', () => {
  it('altı temayı manifestte ve stil dosyasında birlikte tanımlar', () => {
    expect(manifest.contributes.configuration.properties['markdownViewerPro.theme'].enum).toEqual(themes);
    for (const theme of themes) {
      expect(styles).toContain(`body[data-preview-theme='${theme}']`);
    }
  });

  it('kod metnini bütün temalarda siyaha zorlar', () => {
    expect(styles).toContain('--viewer-code-fg: #000000');
    expect(styles).toContain('.markdown-body pre code span');
    expect(styles).toContain('color: var(--viewer-code-fg) !important');
  });
});

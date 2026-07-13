import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';
import taskLists from 'markdown-it-task-lists';
import hljs from 'highlight.js';
import sanitizeHtml from 'sanitize-html';

export interface OutlineItem {
  id: string;
  level: number;
  line: number;
  text: string;
}

export interface DocumentStats {
  words: number;
  characters: number;
  readingMinutes: number;
  headings: number;
}

export interface RenderResult {
  html: string;
  outline: OutlineItem[];
  stats: DocumentStats;
}

export interface RenderOptions {
  resolveImage?: (source: string) => string;
  wordsPerMinute?: number;
}

interface RenderEnvironment {
  outline: OutlineItem[];
  slugs: Map<string, number>;
}

const sourceMappedTypes = new Set([
  'heading_open',
  'paragraph_open',
  'blockquote_open',
  'bullet_list_open',
  'ordered_list_open',
  'list_item_open',
  'table_open',
  'thead_open',
  'tbody_open',
  'tr_open',
  'hr',
]);

function slugify(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

  return slug || 'baslik';
}

function uniqueSlug(value: string, counts: Map<string, number>): string {
  const base = slugify(value);
  const count = counts.get(base) ?? 0;
  counts.set(base, count + 1);
  return count === 0 ? base : `${base}-${count + 1}`;
}

function inlineText(token: MarkdownIt.Token): string {
  if (!token.children) {
    return token.content;
  }

  return token.children
    .filter((child) => ['text', 'code_inline', 'emoji', 'image'].includes(child.type))
    .map((child) => child.type === 'image' ? child.content || child.attrGet('alt') || '' : child.content)
    .join('')
    .trim();
}

function normalizeSequenceDiagram(content: string): string {
  const hadTrailingNewline = content.endsWith('\n');
  const lines = content.replace(/\n$/u, '').split('\n');
  const headerIndex = lines.findIndex((line) => line.trim().length > 0);
  if (headerIndex < 0) {
    return content;
  }

  const actors = [...lines[headerIndex].matchAll(/\[[^\]\n]{1,60}\]/gu)];
  if (actors.length < 2) {
    return content;
  }

  const clusters: number[][] = [];
  for (const line of lines.slice(headerIndex + 1)) {
    for (const match of line.matchAll(/[│├┤┼]/gu)) {
      const position = match.index;
      let cluster = clusters.find((candidate) =>
        Math.abs(candidate.reduce((sum, value) => sum + value, 0) / candidate.length - position) <= 2,
      );
      if (!cluster) {
        cluster = [];
        clusters.push(cluster);
      }
      cluster.push(position);
    }
  }

  const targets = clusters
    .sort((left, right) => right.length - left.length)
    .slice(0, actors.length)
    .map((cluster) => [...cluster].sort((left, right) => left - right)[Math.floor(cluster.length / 2)])
    .sort((left, right) => left - right);

  if (targets.length < actors.length) {
    return content;
  }

  const normalized = lines.map((line, lineIndex) => {
    if (lineIndex <= headerIndex) {
      return line;
    }

    const characters: Array<{ value: string; target?: number }> = [...line].map((value) => ({ value }));
    const boundaries = characters
      .map((character, index) => ({ character, index }))
      .filter(({ character }) => /[│├┤┼]/u.test(character.value));

    for (const boundary of boundaries) {
      const nearest = targets.reduce((best, target) =>
        Math.abs(target - boundary.index) < Math.abs(best - boundary.index) ? target : best,
      );
      if (Math.abs(nearest - boundary.index) <= 3) {
        boundary.character.target = nearest;
      }
    }

    for (const boundary of boundaries) {
      if (boundary.character.target === undefined) {
        continue;
      }
      const currentIndex = characters.indexOf(boundary.character);
      const difference = boundary.character.target - currentIndex;
      if (difference > 0) {
        characters.splice(currentIndex, 0, ...Array.from(
          { length: difference },
          () => ({ value: ' ' }),
        ));
      } else if (difference < 0) {
        let removable = Math.min(-difference, currentIndex);
        while (removable > 0 && characters[currentIndex - removable]?.value !== ' ') {
          removable -= 1;
        }
        if (removable > 0) {
          characters.splice(currentIndex - removable, removable);
        }
      }
    }

    return characters.map((character) => character.value).join('');
  });

  return normalized.join('\n') + (hadTrailingNewline ? '\n' : '');
}

function createMarkdownIt(options: RenderOptions): MarkdownIt {
  const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: true,
    breaks: false,
  });

  md.use(footnote);
  md.use(taskLists, { enabled: true, label: true, labelAfter: true });

  md.core.ruler.push('markdown-viewer-pro-metadata', (state) => {
    const env = state.env as RenderEnvironment;
    env.outline ??= [];
    env.slugs ??= new Map<string, number>();

    for (let index = 0; index < state.tokens.length; index += 1) {
      const token = state.tokens[index];

      if (token.map && sourceMappedTypes.has(token.type)) {
        token.attrSet('data-source-line', String(token.map[0] + 1));
      }

      if (token.type !== 'heading_open') {
        continue;
      }

      const inline = state.tokens[index + 1];
      const text = inline ? inlineText(inline) : '';
      const id = uniqueSlug(text, env.slugs);
      const line = token.map?.[0] !== undefined ? token.map[0] + 1 : 1;
      token.attrSet('id', id);
      env.outline.push({
        id,
        level: Number(token.tag.slice(1)),
        line,
        text: text || 'Başlıksız bölüm',
      });
    }
  });

  const defaultImageRenderer = md.renderer.rules.image;
  md.renderer.rules.image = (tokens, index, rendererOptions, env, self) => {
    const token = tokens[index];
    const source = token.attrGet('src');
    if (source && options.resolveImage) {
      token.attrSet('src', options.resolveImage(source));
    }
    token.attrSet('loading', 'lazy');
    token.attrSet('decoding', 'async');
    return defaultImageRenderer
      ? defaultImageRenderer(tokens, index, rendererOptions, env, self)
      : self.renderToken(tokens, index, rendererOptions);
  };

  md.renderer.rules.fence = (tokens, index) => {
    const token = tokens[index];
    const language = token.info.trim().split(/\s+/u)[0];
    const safeLanguage = /^[\w#+.-]+$/u.test(language) ? language : '';
    const isTextDiagram = !safeLanguage && /[┌┐└┘├┤┬┴┼│─]|(?:-{3,}>)/u.test(token.content);
    const displayContent = isTextDiagram ? normalizeSequenceDiagram(token.content) : token.content;
    const highlighted = safeLanguage && hljs.getLanguage(safeLanguage)
      ? hljs.highlight(displayContent, { language: safeLanguage, ignoreIllegals: true }).value
      : md.utils.escapeHtml(displayContent);
    const line = token.map?.[0] !== undefined ? token.map[0] + 1 : 1;
    const className = safeLanguage ? ` class="language-${md.utils.escapeHtml(safeLanguage)}"` : '';
    const languageAttribute = safeLanguage ? ` data-language="${md.utils.escapeHtml(safeLanguage)}"` : '';
    const diagramAttribute = isTextDiagram ? ' data-diagram="true"' : '';

    return `<pre data-source-line="${line}"${languageAttribute}${diagramAttribute}><code${className}>${highlighted}</code></pre>\n`;
  };

  md.renderer.rules.code_block = (tokens, index) => {
    const token = tokens[index];
    const line = token.map?.[0] !== undefined ? token.map[0] + 1 : 1;
    return `<pre data-source-line="${line}"><code>${md.utils.escapeHtml(token.content)}</code></pre>\n`;
  };

  return md;
}

function sanitize(rendered: string): string {
  return sanitizeHtml(rendered, {
    allowedTags: [
      'a', 'abbr', 'b', 'blockquote', 'br', 'caption', 'code', 'col', 'colgroup',
      'dd', 'del', 'details', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'input', 'kbd',
      'label', 'li', 'mark', 'ol', 'p', 'pre', 's', 'section', 'small', 'span',
      'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th',
      'thead', 'tr', 'u', 'ul', 'var'
    ],
    allowedAttributes: {
      '*': ['class', 'id', 'title', 'data-source-line', 'data-language', 'data-diagram'],
      a: ['href', 'name', 'target', 'rel', 'aria-label'],
      img: ['src', 'alt', 'title', 'width', 'height', 'loading', 'decoding'],
      input: ['type', 'checked', 'class', 'id'],
      label: ['for', 'class'],
      ol: ['start'],
      td: ['align', 'colspan', 'rowspan'],
      th: ['align', 'colspan', 'rowspan'],
      details: ['open'],
      blockquote: ['cite'],
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel', 'data'],
    allowedSchemesByTag: {
      img: ['http', 'https', 'data'],
    },
    allowProtocolRelative: false,
    transformTags: {
      a: (_tagName, attributes) => ({
        tagName: 'a',
        attribs: {
          ...attributes,
          rel: 'noopener noreferrer',
        },
      }),
      img: (_tagName, attributes) => ({
        tagName: 'img',
        attribs: {
          ...attributes,
          loading: 'lazy',
          decoding: 'async',
        },
      }),
    },
  });
}

export function renderMarkdown(markdown: string, options: RenderOptions = {}): RenderResult {
  const env: RenderEnvironment = { outline: [], slugs: new Map() };
  const md = createMarkdownIt(options);
  const rendered = md.render(markdown, env);
  const words = markdown.match(/[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
  const wordsPerMinute = Math.max(1, options.wordsPerMinute ?? 220);

  return {
    html: sanitize(rendered),
    outline: env.outline,
    stats: {
      words,
      characters: markdown.length,
      readingMinutes: words === 0 ? 0 : Math.max(1, Math.ceil(words / wordsPerMinute)),
      headings: env.outline.length,
    },
  };
}

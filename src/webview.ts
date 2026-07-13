interface VsCodeApi<State> {
  getState(): State | undefined;
  setState(state: State): void;
  postMessage(message: unknown): void;
}

declare function acquireVsCodeApi<State = unknown>(): VsCodeApi<State>;

interface OutlineItem {
  id: string;
  level: number;
  line: number;
  text: string;
}

interface PreviewState {
  documentUri?: string;
  outlineVisible?: boolean;
  syncEnabled?: boolean;
  theme?: PreviewTheme;
}

type PreviewTheme = 'paper' | 'sepia' | 'cloud' | 'mint' | 'rose' | 'night';

interface UpdateMessage {
  type: 'update';
  documentUri: string;
  documentName: string;
  html: string;
  outline: OutlineItem[];
  stats: {
    words: number;
    characters: number;
    readingMinutes: number;
    headings: number;
  };
  settings: {
    showOutline: boolean;
    maxContentWidth: number;
    fontSize: number;
    theme: PreviewTheme;
  };
}

const vscode = acquireVsCodeApi<PreviewState>();
const previousState = vscode.getState() ?? {};

const app = requiredElement<HTMLElement>('app');
const preview = requiredElement<HTMLElement>('preview');
const contentScroll = requiredElement<HTMLElement>('content-scroll');
const outline = requiredElement<HTMLElement>('outline');
const outlineItems = requiredElement<HTMLElement>('outline-items');
const documentName = requiredElement<HTMLElement>('document-name');
const stats = requiredElement<HTMLElement>('stats');
const searchInput = requiredElement<HTMLInputElement>('search-input');
const searchCount = requiredElement<HTMLElement>('search-count');
const syncToggle = requiredElement<HTMLButtonElement>('sync-toggle');
const themeSelect = requiredElement<HTMLSelectElement>('theme-select');
const toast = requiredElement<HTMLElement>('toast');

let currentDocumentUri = previousState.documentUri;
let outlineVisible = previousState.outlineVisible;
let syncEnabled = previousState.syncEnabled ?? true;
let currentTheme: PreviewTheme = previousState.theme ?? 'paper';
let searchHits: HTMLElement[] = [];
let currentHit = -1;
let toastTimer: number | undefined;

const readingProgress = document.createElement('div');
readingProgress.className = 'reading-progress';
document.querySelector('.toolbar')?.append(readingProgress);

function requiredElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Eksik webview öğesi: ${id}`);
  }
  return element as T;
}

function saveState(): void {
  vscode.setState({
    documentUri: currentDocumentUri,
    outlineVisible,
    syncEnabled,
    theme: currentTheme,
  });
}

function showToast(message: string): void {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('visible');
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 1800);
}

function applyOutlineVisibility(visible: boolean): void {
  outlineVisible = visible;
  app.classList.toggle('outline-hidden', !visible);
  requiredElement<HTMLButtonElement>('outline-toggle').classList.toggle('active', visible);
  saveState();
}

function applySyncState(enabled: boolean): void {
  syncEnabled = enabled;
  syncToggle.classList.toggle('active', enabled);
  syncToggle.title = enabled ? 'İmleç takibi açık' : 'İmleç takibi kapalı';
  saveState();
}

function applyTheme(theme: PreviewTheme): void {
  currentTheme = theme;
  document.body.dataset.previewTheme = theme;
  themeSelect.value = theme;
  saveState();
}

function renderOutline(items: OutlineItem[]): void {
  outlineItems.replaceChildren();

  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'outline-empty';
    empty.textContent = 'Bu belgede başlık yok.';
    outlineItems.append(empty);
    return;
  }

  const minimumLevel = Math.min(...items.map((item) => item.level));
  for (const item of items) {
    const button = document.createElement('button');
    button.className = 'outline-item';
    button.style.setProperty('--outline-depth', String(item.level - minimumLevel));
    button.textContent = item.text;
    button.title = `${item.text} · satır ${item.line}`;
    button.addEventListener('click', () => {
      document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      vscode.postMessage({ type: 'revealLine', line: item.line });
    });
    outlineItems.append(button);
  }
}

function enhanceCodeBlocks(): void {
  for (const block of preview.querySelectorAll('pre')) {
    if (block.querySelector(':scope > .code-copy')) {
      continue;
    }
    const button = document.createElement('button');
    button.className = 'code-copy';
    button.type = 'button';
    button.textContent = 'Kopyala';
    button.title = 'Kod bloğunu kopyala';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      const text = block.querySelector('code')?.textContent ?? '';
      vscode.postMessage({ type: 'copyText', text });
      showToast('Kod kopyalandı');
    });
    block.append(button);
  }
}

function clearSearchHighlights(): void {
  for (const hit of preview.querySelectorAll('mark.search-hit')) {
    hit.replaceWith(document.createTextNode(hit.textContent ?? ''));
  }
  preview.normalize();
  searchHits = [];
  currentHit = -1;
  searchCount.textContent = '';
}

function updateSearch(): void {
  clearSearchHighlights();
  const query = searchInput.value.trim().toLocaleLowerCase('tr-TR');
  if (!query) {
    return;
  }

  const walker = document.createTreeWalker(preview, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || parent.closest('button, input, textarea, mark.search-hit')) {
        return NodeFilter.FILTER_REJECT;
      }
      return node.textContent?.toLocaleLowerCase('tr-TR').includes(query)
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT;
    },
  });
  const matchingNodes: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    matchingNodes.push(node as Text);
  }

  for (const textNode of matchingNodes) {
    const original = textNode.data;
    const lower = original.toLocaleLowerCase('tr-TR');
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    let matchIndex = lower.indexOf(query);
    while (matchIndex >= 0) {
      fragment.append(document.createTextNode(original.slice(cursor, matchIndex)));
      const mark = document.createElement('mark');
      mark.className = 'search-hit';
      mark.textContent = original.slice(matchIndex, matchIndex + query.length);
      fragment.append(mark);
      searchHits.push(mark);
      cursor = matchIndex + query.length;
      matchIndex = lower.indexOf(query, cursor);
    }
    fragment.append(document.createTextNode(original.slice(cursor)));
    textNode.replaceWith(fragment);
  }

  if (searchHits.length > 0) {
    showHit(0);
  } else {
    searchCount.textContent = '0/0';
  }
}

function showHit(index: number): void {
  if (searchHits.length === 0) {
    return;
  }
  searchHits[currentHit]?.classList.remove('current');
  currentHit = (index + searchHits.length) % searchHits.length;
  const hit = searchHits[currentHit];
  hit.classList.add('current');
  hit.scrollIntoView({ behavior: 'smooth', block: 'center' });
  searchCount.textContent = `${currentHit + 1}/${searchHits.length}`;
}

function scrollToSourceLine(line: number): void {
  if (!syncEnabled) {
    return;
  }

  const elements = [...preview.querySelectorAll<HTMLElement>('[data-source-line]')];
  if (elements.length === 0) {
    return;
  }

  let target = elements[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const element of elements) {
    const sourceLine = Number(element.dataset.sourceLine);
    const distance = sourceLine <= line ? line - sourceLine : (sourceLine - line) * 1.5;
    if (distance < bestDistance) {
      bestDistance = distance;
      target = element;
    }
  }

  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  target.classList.remove('source-flash');
  requestAnimationFrame(() => target.classList.add('source-flash'));
  window.setTimeout(() => target.classList.remove('source-flash'), 900);
}

function applyUpdate(message: UpdateMessage): void {
  const previousMaximum = Math.max(1, contentScroll.scrollHeight - contentScroll.clientHeight);
  const previousRatio = contentScroll.scrollTop / previousMaximum;
  const query = searchInput.value;

  currentDocumentUri = message.documentUri;
  documentName.textContent = message.documentName;
  preview.innerHTML = message.html || '<div class="empty-state">Belge boş.</div>';
  renderOutline(message.outline);
  enhanceCodeBlocks();

  stats.textContent = `${message.stats.words.toLocaleString('tr-TR')} kelime · ${message.stats.readingMinutes} dk · ${message.stats.headings} başlık`;
  document.documentElement.style.setProperty('--content-width', `${message.settings.maxContentWidth}px`);
  document.documentElement.style.setProperty('--preview-font-size', `${message.settings.fontSize}px`);
  applyTheme(message.settings.theme);

  if (outlineVisible === undefined) {
    applyOutlineVisibility(message.settings.showOutline);
  }
  saveState();

  requestAnimationFrame(() => {
    const maximum = Math.max(0, contentScroll.scrollHeight - contentScroll.clientHeight);
    contentScroll.scrollTop = maximum * previousRatio;
    if (query) {
      updateSearch();
    }
  });
}

requiredElement<HTMLButtonElement>('outline-toggle').addEventListener('click', () => {
  applyOutlineVisibility(!outlineVisible);
});
syncToggle.addEventListener('click', () => applySyncState(!syncEnabled));
themeSelect.addEventListener('change', () => {
  const theme = themeSelect.value as PreviewTheme;
  applyTheme(theme);
  vscode.postMessage({ type: 'setTheme', theme });
});
requiredElement<HTMLButtonElement>('export-html').addEventListener('click', () => {
  vscode.postMessage({ type: 'exportHtml' });
});
requiredElement<HTMLButtonElement>('print').addEventListener('click', () => window.print());
requiredElement<HTMLButtonElement>('search-prev').addEventListener('click', () => showHit(currentHit - 1));
requiredElement<HTMLButtonElement>('search-next').addEventListener('click', () => showHit(currentHit + 1));
searchInput.addEventListener('input', updateSearch);
searchInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    showHit(currentHit + (event.shiftKey ? -1 : 1));
  } else if (event.key === 'Escape') {
    searchInput.value = '';
    clearSearchHighlights();
    contentScroll.focus();
  }
});

preview.addEventListener('click', (event) => {
  const target = event.target as HTMLElement;
  const anchor = target.closest<HTMLAnchorElement>('a[href]');
  if (anchor) {
    event.preventDefault();
    const href = anchor.getAttribute('href') ?? '';
    if (href.startsWith('#')) {
      document.getElementById(href.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      vscode.postMessage({ type: 'openLink', href });
    }
    return;
  }

  if (event.altKey) {
    const sourceElement = target.closest<HTMLElement>('[data-source-line]');
    const line = Number(sourceElement?.dataset.sourceLine);
    if (Number.isInteger(line) && line > 0) {
      vscode.postMessage({ type: 'revealLine', line });
    }
  }
});

preview.addEventListener('change', (event) => {
  const checkbox = event.target as HTMLInputElement;
  if (!checkbox.matches('input.task-list-item-checkbox[type="checkbox"]')) {
    return;
  }
  const sourceElement = checkbox.closest<HTMLElement>('[data-source-line]');
  const line = Number(sourceElement?.dataset.sourceLine);
  if (Number.isInteger(line) && line > 0) {
    vscode.postMessage({ type: 'toggleTask', line, checked: checkbox.checked });
  }
});

contentScroll.addEventListener('scroll', () => {
  const maximum = contentScroll.scrollHeight - contentScroll.clientHeight;
  const progress = maximum <= 0 ? 100 : (contentScroll.scrollTop / maximum) * 100;
  readingProgress.style.width = `${Math.min(100, Math.max(0, progress))}%`;
}, { passive: true });

window.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement;
  if (event.key === '/' && !target.matches('input, textarea')) {
    event.preventDefault();
    searchInput.focus();
  }
});

window.addEventListener('message', (event: MessageEvent<UpdateMessage | { type: 'scrollToLine'; line: number }>) => {
  const message = event.data;
  if (message.type === 'update') {
    applyUpdate(message);
  } else if (message.type === 'scrollToLine' && Number.isInteger(message.line)) {
    scrollToSourceLine(message.line);
  }
});

applySyncState(syncEnabled);
applyTheme(currentTheme);
if (outlineVisible !== undefined) {
  applyOutlineVisibility(outlineVisible);
}
vscode.postMessage({ type: 'ready' });

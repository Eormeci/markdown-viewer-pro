import * as path from 'node:path';
import * as vscode from 'vscode';
import { renderMarkdown } from './renderer';

const viewType = 'markdownViewerPro.preview';

type PreviewTheme = 'paper' | 'sepia' | 'cloud' | 'mint' | 'rose' | 'night';
const previewThemes = new Set<PreviewTheme>(['paper', 'sepia', 'cloud', 'mint', 'rose', 'night']);

interface PreviewSettings {
  syncScroll: boolean;
  showOutline: boolean;
  maxContentWidth: number;
  fontSize: number;
  wordsPerMinute: number;
  theme: PreviewTheme;
}

interface WebviewMessage {
  type?: string;
  href?: string;
  text?: string;
  line?: number;
  checked?: boolean;
  theme?: string;
}

function getSettings(): PreviewSettings {
  const config = vscode.workspace.getConfiguration('markdownViewerPro');
  return {
    syncScroll: config.get('syncScroll', true),
    showOutline: config.get('showOutline', true),
    maxContentWidth: config.get('maxContentWidth', 980),
    fontSize: config.get('fontSize', 16),
    wordsPerMinute: config.get('wordsPerMinute', 220),
    theme: config.get<PreviewTheme>('theme', 'paper'),
  };
}

function isMarkdown(document: vscode.TextDocument): boolean {
  return document.languageId === 'markdown' || /\.md(?:own)?$/iu.test(document.uri.path);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

class PreviewSession implements vscode.Disposable {
  private readonly disposables: vscode.Disposable[] = [];
  private updateTimer: NodeJS.Timeout | undefined;
  private ready = false;

  constructor(
    private readonly context: vscode.ExtensionContext,
    readonly document: vscode.TextDocument,
    readonly panel: vscode.WebviewPanel,
    private readonly onDispose: () => void,
  ) {
    panel.title = `Önizleme: ${path.basename(document.uri.path)}`;
    panel.webview.options = {
      enableScripts: true,
      localResourceRoots: this.localResourceRoots(),
    };
    panel.webview.html = this.webviewHtml();

    this.disposables.push(
      panel.onDidDispose(() => this.dispose()),
      panel.webview.onDidReceiveMessage((message: unknown) => this.handleMessage(message)),
    );
  }

  reveal(column?: vscode.ViewColumn): void {
    this.panel.reveal(column, true);
  }

  scheduleUpdate(): void {
    clearTimeout(this.updateTimer);
    this.updateTimer = setTimeout(() => void this.update(), 90);
  }

  async update(): Promise<void> {
    clearTimeout(this.updateTimer);
    this.updateTimer = undefined;

    const settings = getSettings();
    const result = renderMarkdown(this.document.getText(), {
      resolveImage: (source) => this.resolveImage(source),
      wordsPerMinute: settings.wordsPerMinute,
    });
    this.panel.title = `Önizleme: ${path.basename(this.document.uri.path)}`;

    if (!this.ready) {
      return;
    }

    await this.panel.webview.postMessage({
      type: 'update',
      documentUri: this.document.uri.toString(),
      documentName: path.basename(this.document.uri.path),
      html: result.html,
      outline: result.outline,
      stats: result.stats,
      settings,
    });
  }

  syncToLine(line: number): void {
    if (!this.ready || !getSettings().syncScroll) {
      return;
    }
    void this.panel.webview.postMessage({ type: 'scrollToLine', line: line + 1 });
  }

  dispose(): void {
    clearTimeout(this.updateTimer);
    for (const disposable of this.disposables.splice(0)) {
      disposable.dispose();
    }
    this.onDispose();
  }

  private localResourceRoots(): vscode.Uri[] {
    const roots = [vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'media')];
    const documentDirectory = this.document.uri.with({
      path: this.document.uri.path.slice(0, this.document.uri.path.lastIndexOf('/') + 1),
    });
    roots.push(documentDirectory);

    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      roots.push(folder.uri);
    }

    return roots;
  }

  private resolveImage(source: string): string {
    if (/^(?:https?:|data:)/iu.test(source)) {
      return source;
    }

    const cleanSource = source.split(/[?#]/u, 1)[0];
    let decodedSource = cleanSource;
    try {
      decodedSource = decodeURIComponent(cleanSource);
    } catch {
      // Hatalı yüzde kodlamasını dosya adı olarak kullanmayı dene.
    }

    let resource: vscode.Uri;
    if (this.document.uri.scheme === 'file') {
      const filePath = path.isAbsolute(decodedSource)
        ? decodedSource
        : path.resolve(path.dirname(this.document.uri.fsPath), decodedSource);
      resource = vscode.Uri.file(filePath);
    } else {
      const base = this.document.uri.with({
        path: this.document.uri.path.slice(0, this.document.uri.path.lastIndexOf('/') + 1),
      });
      resource = vscode.Uri.joinPath(base, decodedSource);
    }

    return this.panel.webview.asWebviewUri(resource).toString(true);
  }

  private async handleMessage(rawMessage: unknown): Promise<void> {
    if (!rawMessage || typeof rawMessage !== 'object') {
      return;
    }

    const message = rawMessage as WebviewMessage;
    switch (message.type) {
      case 'ready':
        this.ready = true;
        await this.update();
        break;
      case 'copyText':
        if (typeof message.text === 'string') {
          await vscode.env.clipboard.writeText(message.text);
        }
        break;
      case 'setTheme':
        if (previewThemes.has(message.theme as PreviewTheme)) {
          await vscode.workspace.getConfiguration('markdownViewerPro').update(
            'theme',
            message.theme as PreviewTheme,
            vscode.ConfigurationTarget.Global,
          );
        }
        break;
      case 'exportHtml':
        await exportDocument(this.context, this.document);
        break;
      case 'openLink':
        if (typeof message.href === 'string') {
          await this.openLink(message.href);
        }
        break;
      case 'revealLine':
        if (Number.isInteger(message.line) && (message.line ?? 0) > 0) {
          await this.revealSourceLine((message.line as number) - 1);
        }
        break;
      case 'toggleTask':
        if (Number.isInteger(message.line) && typeof message.checked === 'boolean') {
          await this.toggleTask((message.line as number) - 1, message.checked);
        }
        break;
    }
  }

  private async openLink(href: string): Promise<void> {
    if (/^(?:https?:|mailto:|tel:)/iu.test(href)) {
      await vscode.env.openExternal(vscode.Uri.parse(href));
      return;
    }

    if (href.startsWith('#') || href.trim() === '') {
      return;
    }

    const [rawPath] = href.split('#', 1);
    let decodedPath = rawPath;
    try {
      decodedPath = decodeURIComponent(rawPath);
    } catch {
      // Geçersiz yüzde kodlamasını olduğu gibi kullan.
    }

    const target = this.document.uri.scheme === 'file'
      ? vscode.Uri.file(path.resolve(path.dirname(this.document.uri.fsPath), decodedPath))
      : vscode.Uri.joinPath(
          this.document.uri.with({ path: this.document.uri.path.replace(/[^/]+$/u, '') }),
          decodedPath,
        );

    try {
      if (/\.md(?:own)?$/iu.test(target.path)) {
        const linkedDocument = await vscode.workspace.openTextDocument(target);
        await vscode.window.showTextDocument(linkedDocument, {
          viewColumn: vscode.ViewColumn.Beside,
          preview: true,
        });
      } else {
        await vscode.commands.executeCommand('vscode.open', target);
      }
    } catch {
      void vscode.window.showWarningMessage(`Bağlantı açılamadı: ${href}`);
    }
  }

  private async revealSourceLine(line: number): Promise<void> {
    const safeLine = Math.max(0, Math.min(line, this.document.lineCount - 1));
    const position = new vscode.Position(safeLine, 0);
    let editor = vscode.window.visibleTextEditors.find(
      (candidate) => candidate.document.uri.toString() === this.document.uri.toString(),
    );

    if (!editor) {
      editor = await vscode.window.showTextDocument(this.document, {
        viewColumn: vscode.ViewColumn.One,
        preserveFocus: false,
        preview: false,
      });
    }

    editor.selection = new vscode.Selection(position, position);
    editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }

  private async toggleTask(line: number, checked: boolean): Promise<void> {
    if (line < 0 || line >= this.document.lineCount) {
      return;
    }

    const sourceLine = this.document.lineAt(line);
    const match = /^(\s*(?:(?:[-+*])|(?:\d+[.)]))\s+)\[([ xX])\]/u.exec(sourceLine.text);
    if (!match) {
      await this.update();
      return;
    }

    const markerIndex = match[1].length + 1;
    const edit = new vscode.WorkspaceEdit();
    edit.replace(
      this.document.uri,
      new vscode.Range(line, markerIndex, line, markerIndex + 1),
      checked ? 'x' : ' ',
    );
    await vscode.workspace.applyEdit(edit);
  }

  private webviewHtml(): string {
    const styleUri = this.panel.webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'media', 'styles.css'),
    );
    const scriptUri = this.panel.webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'media', 'webview.js'),
    );
    const csp = [
      "default-src 'none'",
      `img-src ${this.panel.webview.cspSource} https: data:`,
      `style-src ${this.panel.webview.cspSource}`,
      `script-src ${this.panel.webview.cspSource}`,
      `font-src ${this.panel.webview.cspSource}`,
    ].join('; ');

    return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${styleUri}">
  <title>Markdown Viewer Pro</title>
</head>
<body>
  <div class="app" id="app">
    <header class="toolbar">
      <button id="outline-toggle" class="icon-button" title="Başlıkları aç/kapat" aria-label="Başlıkları aç/kapat">☰</button>
      <div class="document-info">
        <strong id="document-name">Markdown</strong>
        <span id="stats" aria-live="polite"></span>
      </div>
      <div class="toolbar-spacer"></div>
      <label class="theme-picker" title="Önizleme teması">
        <span>Tema</span>
        <select id="theme-select" aria-label="Önizleme teması">
          <option value="paper">Kağıt</option>
          <option value="sepia">Sepya</option>
          <option value="cloud">Bulut</option>
          <option value="mint">Nane</option>
          <option value="rose">Gül</option>
          <option value="night">Gece</option>
        </select>
      </label>
      <div class="search-box" role="search">
        <input id="search-input" type="search" placeholder="Ara…  /" aria-label="Önizlemede ara">
        <span id="search-count" aria-live="polite"></span>
        <button id="search-prev" class="compact-button" title="Önceki sonuç" aria-label="Önceki sonuç">↑</button>
        <button id="search-next" class="compact-button" title="Sonraki sonuç" aria-label="Sonraki sonuç">↓</button>
      </div>
      <button id="sync-toggle" class="icon-button active" title="İmleç takibini aç/kapat" aria-label="İmleç takibini aç/kapat">↕</button>
      <button id="export-html" class="icon-button" title="HTML olarak dışa aktar" aria-label="HTML olarak dışa aktar">⇩</button>
      <button id="print" class="icon-button" title="Yazdır veya PDF kaydet" aria-label="Yazdır veya PDF kaydet">⎙</button>
    </header>
    <div class="workspace">
      <aside id="outline" class="outline" aria-label="Belge başlıkları">
        <div class="outline-title">İçindekiler</div>
        <nav id="outline-items"></nav>
      </aside>
      <main id="content-scroll" class="content-scroll" tabindex="0">
        <article id="preview" class="markdown-body">
          <div class="empty-state">Önizleme hazırlanıyor…</div>
        </article>
      </main>
    </div>
  </div>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>
  <script src="${scriptUri}"></script>
</body>
</html>`;
  }
}

class PreviewManager implements vscode.Disposable {
  private readonly sessions = new Map<string, PreviewSession>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly context: vscode.ExtensionContext) {
    this.disposables.push(
      vscode.workspace.onDidChangeTextDocument((event) => {
        this.sessions.get(event.document.uri.toString())?.scheduleUpdate();
      }),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration('markdownViewerPro')) {
          for (const session of this.sessions.values()) {
            session.scheduleUpdate();
          }
        }
      }),
      vscode.window.onDidChangeTextEditorSelection((event) => {
        this.sessions.get(event.textEditor.document.uri.toString())
          ?.syncToLine(event.selections[0]?.active.line ?? 0);
      }),
    );
  }

  async open(document: vscode.TextDocument, column: vscode.ViewColumn): Promise<void> {
    const key = document.uri.toString();
    const existing = this.sessions.get(key);
    if (existing) {
      existing.reveal(column);
      await existing.update();
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      viewType,
      `Önizleme: ${path.basename(document.uri.path)}`,
      { viewColumn: column, preserveFocus: true },
      { enableScripts: true, retainContextWhenHidden: true },
    );
    this.attach(document, panel);
  }

  async revive(panel: vscode.WebviewPanel, state: unknown): Promise<void> {
    const documentUri = state && typeof state === 'object'
      ? (state as { documentUri?: unknown }).documentUri
      : undefined;
    if (typeof documentUri !== 'string') {
      panel.dispose();
      return;
    }

    try {
      const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(documentUri));
      this.attach(document, panel);
    } catch {
      panel.dispose();
    }
  }

  dispose(): void {
    for (const session of [...this.sessions.values()]) {
      session.dispose();
    }
    for (const disposable of this.disposables.splice(0)) {
      disposable.dispose();
    }
  }

  private attach(document: vscode.TextDocument, panel: vscode.WebviewPanel): void {
    const key = document.uri.toString();
    const session = new PreviewSession(this.context, document, panel, () => {
      if (this.sessions.get(key) === session) {
        this.sessions.delete(key);
      }
    });
    this.sessions.set(key, session);
  }
}

async function activeMarkdownDocument(): Promise<vscode.TextDocument | undefined> {
  const document = vscode.window.activeTextEditor?.document;
  if (!document || !isMarkdown(document)) {
    void vscode.window.showWarningMessage('Önce bir Markdown dosyası açın.');
    return undefined;
  }
  return document;
}

async function exportDocument(
  context: vscode.ExtensionContext,
  document: vscode.TextDocument,
): Promise<void> {
  const settings = getSettings();
  const rendered = renderMarkdown(document.getText(), { wordsPerMinute: settings.wordsPerMinute });
  const target = await vscode.window.showSaveDialog({
    defaultUri: document.uri.with({ path: document.uri.path.replace(/\.md(?:own)?$/iu, '') + '.html' }),
    filters: { HTML: ['html', 'htm'] },
    saveLabel: 'HTML Olarak Kaydet',
  });
  if (!target) {
    return;
  }

  const title = path.basename(document.uri.path).replace(/\.md(?:own)?$/iu, '');
  const stylesheet = await vscode.workspace.fs.readFile(
    vscode.Uri.joinPath(context.extensionUri, 'dist', 'media', 'export.css'),
  );
  const html = `<!doctype html>
<html lang="tr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <style>${Buffer.from(stylesheet).toString('utf8')}</style>
</head>
<body>
  <main class="markdown-body">${rendered.html}</main>
</body>
</html>`;

  await vscode.workspace.fs.writeFile(target, Buffer.from(html, 'utf8'));
  const action = await vscode.window.showInformationMessage(
    `HTML oluşturuldu: ${path.basename(target.path)}`,
    'Dosyayı Aç',
  );
  if (action === 'Dosyayı Aç') {
    await vscode.env.openExternal(target);
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const manager = new PreviewManager(context);
  context.subscriptions.push(
    manager,
    vscode.commands.registerCommand('markdownViewerPro.openPreview', async () => {
      const document = await activeMarkdownDocument();
      if (document) {
        await manager.open(document, vscode.ViewColumn.Active);
      }
    }),
    vscode.commands.registerCommand('markdownViewerPro.openPreviewToSide', async () => {
      const document = await activeMarkdownDocument();
      if (document) {
        await manager.open(document, vscode.ViewColumn.Beside);
      }
    }),
    vscode.commands.registerCommand('markdownViewerPro.exportHtml', async () => {
      const document = await activeMarkdownDocument();
      if (document) {
        await exportDocument(context, document);
      }
    }),
    vscode.window.registerWebviewPanelSerializer(viewType, {
      deserializeWebviewPanel: (panel, state) => manager.revive(panel, state),
    }),
  );
}

export function deactivate(): void {
  // Tüm kaynaklar ExtensionContext üzerinden otomatik olarak kapatılır.
}

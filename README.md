# Markdown Viewer Pro

VS Code içinde hızlı, güvenli ve günlük kullanıma uygun canlı Markdown önizlemesi.

## Hızlı kullanım

1. Bir `.md` dosyası açın.
2. Sağ üstteki önizleme simgesine tıklayın veya `Ctrl+Alt+M` (`macOS`: `Cmd+Alt+M`) kullanın.
3. Yazmaya devam edin; açık önizleme otomatik güncellenir.

Komut Paleti'nde `Markdown Viewer Pro` yazarak bütün komutlara ulaşabilirsiniz.

## Neler var?

- Yazarken gecikmeli canlı önizleme; her tuşta paneli yeniden yaratmaz.
- VS Code temasından bağımsız Kağıt, Sepya, Bulut, Nane, Gül ve Gece temaları.
- Başlıklardan otomatik içindekiler paneli.
- Editör imleciyle önizleme arasında satır takibi.
- `Alt+tıklama` ile önizlemeden kaynak Markdown satırına dönüş.
- Önizleme içinde hızlı arama: `/`, `Enter`, `Shift+Enter`, `Esc`.
- GFM tabloları, görev listeleri, üstü çizili metin ve otomatik bağlantılar.
- Görev kutularını önizlemeden işaretleyerek Markdown kaynağını güncelleme.
- Kod renklendirme ve her kod bloğunda tek tıkla kopyalama.
- Yakın sütun hatalarını da düzelten ASCII/Unicode akış ve mimari diyagramları.
- Dipnotlar, ham HTML'in güvenli alt kümesi ve yerel/uzak görseller.
- Kelime, başlık ve tahmini okuma süresi bilgisi.
- Bağımsız HTML dışa aktarma, yazdırma/PDF.
- Panel kapatılmadan sekme değiştirildiğinde durum ve kaydırma konumunu koruma.

## Ayarlar

- `markdownViewerPro.syncScroll`: editör imlecini önizlemede takip et.
- `markdownViewerPro.showOutline`: içindekiler panelini başlangıçta göster.
- `markdownViewerPro.maxContentWidth`: içerik genişliği (`560–1800 px`).
- `markdownViewerPro.fontSize`: önizleme yazı boyutu (`12–28 px`).
- `markdownViewerPro.wordsPerMinute`: okuma süresi hesabının hızı.
- `markdownViewerPro.theme`: Altı önizleme temasından birini seçer.

## Geliştirme

```bash
npm install
npm run check
npm test
npm run compile
```

Projeyi VS Code ile açıp `F5` tuşuna basın. Yeni Extension Development Host penceresinde bir Markdown dosyası açın ve `Ctrl+Alt+M` kullanın.

Kurulabilir paket üretmek için:

```bash
npm run package
```

Oluşan `.vsix` dosyası VS Code'da **Extensions → … → Install from VSIX…** yoluyla kurulabilir.

## Yapı nasıl çalışıyor?

- `package.json`, komutları, menüleri, kısayolu ve ayarları VS Code'a bildirir.
- `src/extension.ts`, Extension Host içinde belgeleri ve Webview yaşam döngüsünü yönetir.
- `src/renderer.ts`, Markdown'ı HTML'e dönüştürür, kodu renklendirir ve çıktıyı temizler.
- `src/webview.ts`, arama, içindekiler, görev kutuları ve panel etkileşimlerini yönetir.
- `media/styles.css`, VS Code tema değişkenlerini kullanan önizleme arayüzüdür.

Markdown kaynaklı HTML doğrudan çalıştırılmaz. Çıktı izinli etiket ve özellik listesiyle temizlenir; Webview, sıkı bir Content Security Policy ile yalnızca paketlenmiş betiği çalıştırır. Yerel dosya erişimi belge klasörü ve açık çalışma alanlarıyla sınırlandırılır.

## Bilinen sınır

Standart Markdown görsel sözdizimiyle eklenen yerel görseller çözümlenir. Ham HTML içindeki göreli `<img>` yolları bilerek yeniden yazılmaz.

# Markdown Viewer Pro

> Hızlı, odaklı ve VS Code temasından bağımsız bir Markdown çalışma alanı.

Bu belge, eklentinin günlük kullanımda en çok işinize yarayacak özelliklerini tek bir yerde denemeniz için hazırlandı. Önizlemeyi açın, bu metni düzenleyin ve değişikliklerin **anında** sağ tarafa yansıdığını görün.

## Bugünün planı

- [x] Proje iskeletini hazırla
- [x] Canlı önizlemeyi çalıştır
- [x] Dokümantasyonu gözden geçir
- [x] İlk sürümü ekiple paylaş

Görev kutularına doğrudan önizleme üzerinden tıklayabilirsiniz. Kaynak Markdown otomatik olarak güncellenir.

## Sürüm özeti

| Alan | Durum | Not |
| :--- | :---: | ---: |
| Canlı önizleme | ✅ Hazır | Otomatik yenilenir |
| Tema seçenekleri | ✅ 6 tema | Paper, Sepia, Cloud, Mint, Rose, Night |
| Kod blokları | ✅ Hazır | Renklendirme + tek tıkla kopyalama |
| Diyagramlar | ✅ Hazır | ASCII ve Unicode hizalama desteği |

## Akış diyagramı

Yakın sütunlarda yazılmış metin tabanlı akışlar, önizlemede okunabilir bir diyagram olarak düzenlenir:

```text
[Editor]                         [Preview]                       [Renderer]
    │  document change event'i      │                               │
    ├───────────────────────────────>│  renderMarkdown(source)       │
    │                                ├──────────────────────────────>│
    │                                │  güvenli HTML + başlıklar     │
    │                                │<──────────────────────────────┤
    │  imleç satırı                  │                               │
    ├───────────────────────────────>│  ilgili bölüme kaydır          │
    │                                │                               │
    │  Alt+tıklama ile kaynağa dön   │                               │
    │<───────────────────────────────┤                               │
```

## Kod örneği

```ts
type PreviewTheme = "paper" | "sepia" | "cloud" | "mint" | "rose" | "night";

function openPreview(fileName: string, theme: PreviewTheme = "paper") {
  const status = `${fileName} • ${theme} • canlı`;
  return { status, autoRefresh: true, syncScroll: true };
}

console.log(openPreview("README.md", "sepia"));
```

## Metin biçimleri

Markdown Viewer Pro; **kalın**, *italik*, ~~üstü çizili~~ ve `satır içi kod` biçimlerini destekler. Bağlantılar güvenli biçimde açılır: [Visual Studio Code](https://code.visualstudio.com/).

> **İpucu:** Önizlemede `/` tuşuna basarak aramayı açın. `Enter` sonraki, `Shift+Enter` önceki sonucu gösterir; `Esc` aramayı kapatır.

## Küçük bir kontrol listesi

1. Sağ üstteki tema menüsünden açık bir tema seçin.
2. İçindekiler panelinden başlıklar arasında geçin.
3. Bir kod bloğundaki **Kopyala** düğmesini deneyin.
4. Editörde başka bir başlığa tıklayıp imleç takibini gözlemleyin.
5. Komut Paleti'nden HTML dışa aktarmayı çalıştırın.

## Dipnotlar

Uzun dokümanlarda tahmini okuma süresi ve başlık sayısı üst çubukta görünür.[^preview]

[^preview]: Bu örnek belge, Markdown Viewer Pro'nun ekran görüntülerini ve temel özelliklerini göstermek için hazırlanmıştır.

---

Hazırsanız `Ctrl+Alt+M` (`macOS`: `Cmd+Alt+M`) ile önizlemeyi açın.

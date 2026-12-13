# Kale Savunması 🏰

Three.js ile yapılmış 3D kuşatma savunma oyunu. Kalenin kapısındaki balistanın başına geç,
dalga dalga gelen koçbaşlarını, mancınıkları ve kuşatma kulelerini surlara ulaşmadan yık.

**Oyna:** https://furkanmc47-hue.github.io/kale-savunmasi/
(ya da `index.html` dosyasını çift tıkla — internet gerekmez)

## Kontroller
| Tuş | İş |
|---|---|
| Fare | Nişan al (yerdeki halka) |
| Sol tık / Boşluk | Balista: hızlı, tek hedef |
| Sağ tık / F | Mancınık: yavaş, alan hasarı |
| Q | Kaynar yağ (mağazadan açılır) |
| Tekerlek | Kamerayı yaklaştır / uzaklaştır |
| 1 · 2 · 3 | Kışlada piyade / okçu / şövalye yetiştir |
| C | Kamera: balista / kuşbakışı |
| K | Kral olarak şehirde gez (W/S yürü, A/D dön, Shift koş, E tahta otur) |
| T · P · M | 2× hız · Duraklat · Ses |

## Neler var
- 5 düşman türü: Koçbaşı, Balista, Mancınık, Kuşatma Kulesi, Büyük Mancınık. Yıkılınca harabeye dönüşürler.
- Dalgalar arasında Cephanelik: onarım, balista/mancınık yükseltmeleri, otomatik taret balistaları, kaynar yağ, sur güçlendirme.
- Kral sensin: menüde adını yaz, baş harfi tüm bayraklarda görünür; sarayın önünde tahtında oturur.
- Sarayın arkasında surlarla çevrili bir şehir ve kışla. Yetiştirilen askerler kışladan çıkıp kaleden geçerek cepheye yürür, kuşatma makinelerini durdurup savaşır.
- Düşman makineleri kırmızı bayraklı. İlerleme her dalga sonunda otomatik kaydedilir (Devam Et / Son dalgadan devam).
- Parçacık efektleri (toz, duman, kıymık, su sıçraması, ateş), WebAudio ile üretilen sesler, en iyi dalga kaydı.

## Geliştirme
Kaynak kod `src/`, modeller `assets/` klasöründe. Değişiklikten sonra `node build.mjs` çalıştırınca
modeller dahil her şey tek bir `game.js` dosyasına paketlenir. Three.js ve esbuild,
`../../misket-labirent/node_modules` klasöründen kullanılır.

Modeller: [Kenney Castle Kit](https://kenney.nl/assets/castle-kit) (CC0).

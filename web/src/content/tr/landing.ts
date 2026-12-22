// Turkish: the landing page (/).
export const landing = {
  meta: { title: 'ai visibility · Yanıt siz olun.', description: 'ChatGPT, Claude, Gemini ve Perplexity markanızı nasıl anlatıyor, neden rakipler öneriliyor, neyi düzeltmelisiniz, görün.' },
  nav: { product: 'Ürün', howItWorks: 'Nasıl çalışır', faq: 'SSS', cta: 'Demoyu aç', label: 'Ana menü' },
  hero: {
    eyebrow: 'Pazarlama ekipleri için yapay zekâ görünürlüğü', headline: 'Alıcılar yapay zekâya sorduğunda yanıt siz olun',
    subhead: 'ai visibility, ChatGPT, Claude, Gemini ve Perplexity’nin markanızı nasıl anlattığını, neden rakiplerin önerildiğini ve neyi düzeltmeniz gerektiğini gösterir. Her değişikliği siz onaylarsınız.',
    primaryCta: { label: 'Demoyu aç' }, secondaryCta: { label: 'İzlemeye başla' }, note: 'API anahtarı olmadan simülasyon verisiyle çalışır. Gerçek yanıtlar için anahtar ekleyin.',
  },
  heroExample: {
    caption: 'Örnek yanıt. Markalar kurgudur.', engine: 'Perplexity', prompt: '10 kişilik bir satış ekibi için en iyi CRM hangisi?',
    answer: 'Küçük bir ekip için en çok üç seçenek öne çıkıyor: Acme, Northwind ve Globex. En hızlı kurulan ve fiyatı en açık olan Acme.', highlight: 'Acme', metrics: 'Görünürlük 42 · +6 puan',
  },
  logos: { label: 'Yanıtları izlenen asistanlar' },
  demoFailed: 'Demo açılamadı. ai visibility sunucusunun çalıştığından emin olup yeniden deneyin.',
  vignetteCaption: 'Temsilî örnek',
  vignette: { brand: 'Markanız', rival: 'Northwind', summary: 'B2B destek ekipleri için yardım masası yazılımı.' },
  statsLabel: 'Rakamlarla ai visibility',
  problem: {
    eyebrow: 'Değişen alışkanlık', title: 'Alıcılar artık önce yapay zekâya soruyor',
    body: 'Ürün araştırmalarının giderek artan bir kısmı bir yapay zekâ asistanında başlıyor. Asistan iki üç seçenek sayıyor. Aralarında değilseniz kısa listenin dışındasınız ve bunu analitik aracınızda göremezsiniz.',
    points: [
      { title: 'Bakılacak bir sıra yok', body: 'Yanıtlar motora, güne ve sorunun yazılışına göre değişir. İzlenecek bir 1. sıra bulunmaz.' },
      { title: 'Sayılacak bir tık yok', body: 'Yapay zekâ yanıtlarının çoğu ziyaret göndermez, kayıp trafiğinize yansımaz.' },
      { title: 'Çözüm belli değil', body: 'SEO araçları sıralama raporlar. Asistanın neden başkasını önerdiğini söylemez.' },
    ],
  },
  modules: {
    monitor: {
      eyebrow: 'İzleme', title: 'Nerede olduğunuzu görün',
      body: 'Alıcılarınızın sorduğu soruları altı yapay zekâ asistanında izleyin. Tek bir görünürlük skoru, rakiplere karşı ses payınız, ortalama sıranız ve duygu puanınız elinizde olsun.',
      bullets: ['Her rakam arkasındaki yanıtlara bağlanır', 'Motora, soruya ve öneme göre kırılım', 'Her asistanın gösterdiği kaynaklar, sahiplerine göre'], proof: 'Her rakam arkasındaki yanıtlara bağlanır.',
    },
    diagnose: {
      eyebrow: 'Teşhis', title: 'Neden kaybettiğinizi bilin',
      body: 'ai visibility sizi ve lider rakibi içerik kapsamından kaynak otoritesine beş etkende puanlar, her farkı gerçek yanıtlara ve atıflara dayandırır.',
      bullets: ['Kaybedilen sorular ve her birinde öne geçen rakip', 'Motor bazında etken skorları', 'Kendiniz denetleyebileceğiniz dayanaklar'], proof: 'Yanıt, kaynak ve fark ortada.',
    },
    act: {
      eyebrow: 'Aksiyon', title: 'Kontrol sizdeyken düzeltin',
      body: 'Etkisine ve zahmetine göre sıralı düzeltmeler alın. Taslakları ajan yazar: llms.txt, karşılaştırma ve SSS sayfaları, schema, tanıtım e-postaları. Siz inceleyip onaylarsınız.',
      bullets: ['Düzenleyip onayladığınız, kopyaladığınız ya da indirdiğiniz taslaklar', 'Yöneticinizin gerçekten okuyacağı haftalık özet', 'Onayınız olmadan hiçbir şey yayına girmez'], proof: 'Onayınız olmadan hiçbir şey yayına girmez.',
    },
    crawlers: {
      eyebrow: 'Yapay zekâ botları', title: 'Sitenizi hangi yapay zekâ okuyor, görün',
      body: 'GPTBot, ClaudeBot, PerplexityBot ve 50’den fazla başka yapay zekâ botunun ne zaman geldiğini, neyi okuduğunu, nereye hiç ulaşmadığını bilin. Yapay zekâ yanıtlarından kimlerin geldiğini de görün.',
      bullets: ['İşleticiye ve amaca göre gruplanmış botlar', 'Okunan sayfalar, kaçırılan sayfalar, yanıt kodları', 'ChatGPT, Perplexity, Gemini ve diğerlerinden gelen ziyaretçiler'], proof: 'GPTBot 212 sayfa okudu. /pricing sayfasına hiç ulaşmadı.',
    },
    readiness: {
      eyebrow: 'Yapay zekâ uyumu', title: 'Sitenizi kaynak gösterilebilir kılın',
      body: 'Tek denetimde yapay zekâ botlarının ihtiyaç duyduğu her şeye bakılır: bot bazında robots.txt kuralları, llms.txt, yapısal veri, meta etiketleri ve sunucuda oluşturulan içerik.',
      bullets: ['Her biri sade bir çözümle gelen 20’den fazla denetim', 'robots.txt dosyanızın hangi botlara izin verdiği, hangilerini engellediği', 'Eksik dosyaların onayınıza sunulan taslakları'], proof: 'Kalan her denetim çözümüyle gelir.',
    },
  },
  howItWorks: {
    eyebrow: 'Nasıl çalışır', title: 'İlk kontrolden ilk düzeltmeye',
    steps: [
      { title: 'Markanızı ekleyin', body: 'Web sitenizi ve rakiplerinizi girin. ai visibility alıcılarınızın sorması olası soruları önerir.' },
      { title: 'Kontrolü başlatın', body: 'ai visibility bütün soruları takviminize göre her asistana sorar, her anılmayı, sırayı ve atfı kaydeder.' },
      { title: 'Önemli olanı düzeltin', body: 'Sıralı düzeltmeleri uygulayın, ajan taslaklarını onaylayın, haftalık özeti paylaşın.' },
    ],
  },
  stats: [
    { value: '6', label: 'izlenen yapay zekâ asistanı' }, { value: '50+', label: 'tanınan yapay zekâ botu ve ajanı' }, { value: '20+', label: 'yapay zekâ uyum denetimi' }, { value: '0', label: 'onayınız olmadan yayımlanan değişiklik' },
  ],
  faq: {
    title: 'Sorular',
    items: [
      { q: 'Yapay zekâ görünürlüğünü nasıl ölçüyorsunuz?', a: 'ai visibility izlediğiniz soruları her asistana gönderip yanıtları okur. Görünürlük, sizden bahseden yanıtların oranıdır. Ses payı anılmalarınızı rakiplerinizinkiyle karşılaştırır. Sıra, kaçıncı anıldığınızı, duygu ise her anılmanın tonunu gösterir. Her rakam yanıtlara bağlanır.' },
      { q: 'Canlı ile simülasyon arasındaki fark nedir?', a: 'Canlıda her motorun API’si sizin anahtarınızla çağrılır, motor destekliyorsa web araması da açıktır ve gerçek yanıt kaydedilir. Anahtarı olmayan motor simülasyonda çalışır: her ekranı gezebilmeniz için gerçekçi örnek yanıtlar üretir. Simülasyon verisi her zaman etiketlidir. Anahtar eklediğinizde motor sonraki kontrolde canlıya geçer.' },
      { q: 'Hangi yapay zekâ asistanlarını izliyorsunuz?', a: 'ChatGPT, Claude, Gemini, Perplexity, Grok ve DeepSeek. Her proje için istediğiniz bileşimi seçin. Yapay zekâ trafiğinde Microsoft Copilot, Meta AI ve başka asistanlardan gelen ziyaretçiler de tanınır.' },
      { q: 'API sonuçları kullanıcıların uygulamalarda gördüğüyle aynı mı?', a: 'Yakın ama birebir aynı değil. Son kullanıcı uygulamaları kişiselleştirme, hafıza ve kendi ayarlarını ekler. Aynı soruları API üzerinden düzenli izlemek tutarlı bir taban verir, eğilimi görmek için de bu gerekir.' },
      { q: 'Hangi bot verilerini topluyorsunuz, kim görüyor?', a: 'Yalnızca bilinen yapay zekâ botlarının ziyaretleri ve yapay zekâ yönlendirmeleri saklanır, kalanı geldiği anda atılır. Bot ziyaretlerinde zaman, sayfa, durum kodu, user agent ve IP tutulur. Yönlendirme kodu çerez bırakmaz, ziyaretçi IP’leri saklanmaz. Veriler projenizde kalır ve yalnızca raporlarınız için kullanılır.' },
      { q: 'Ajan kendiliğinden bir şey yayımlar mı?', a: 'Hayır. Ajan taslak yazar: llms.txt, karşılaştırma ve SSS sayfaları, schema işaretlemesi, robots.txt kuralları, tanıtım e-postaları. Her biri bir insan inceleyene kadar taslak olarak bekler. Onaylar, kopyalar ya da indirir ve yayına kendiniz alırsınız. ai visibility sitenizi değiştirmez, sizin adınıza e-posta göndermez.' },
      { q: 'SEO araçlarından farkı ne?', a: 'SEO araçları arama sonuç sayfalarındaki sıralamayı ve tıklamaları izler. Yapay zekâ asistanı tek bir yanıt yazar, birkaç marka anar, birkaç kaynak gösterir. ai visibility bu yanıtı ölçer: kim, kaçıncı sırada, hangi tonla, hangi kaynaklara dayanarak anılıyor. Arkasındaki bot ziyaretlerini de gösterir. Ekiplerin çoğu ikisini birlikte kullanır.' },
      { q: 'Ne sıklıkta kontrol ediyorsunuz?', a: 'Günlük, haftalık ya da siz başlattığınızda. Her proje için ayrı ayarlanır. Yanıtlar günden güne değiştiği için raporlar tek bir yanıta takılmadan kontroller arasındaki eğilimi gösterir.' },
    ],
  },
  finalCta: { title: 'Yapay zekâ sizin için ne diyor, görün', body: 'Demoyu tek tıkla açın ya da markanızı ekleyip ilk kontrolü başlatın.', primaryCta: { label: 'Demoyu aç' }, secondaryCta: { label: 'İzlemeye başla' } },
  footer: {
    tagline: 'Yanıt siz olun.',
    columns: {
      product: { title: 'Ürün', links: [{ label: 'İzleme' }, { label: 'Teşhis' }, { label: 'Aksiyon' }, { label: 'Yapay zekâ botları' }, { label: 'Yapay zekâ uyumu' }] },
      start: { title: 'Başlayın', links: [{ label: 'Demoyu aç' }, { label: 'İzlemeye başla' }, { label: 'SSS' }] },
    },
    disclaimer: 'ai visibility’nin OpenAI, Anthropic, Google, Perplexity, xAI ya da DeepSeek ile bağlantısı yoktur. Ürün adları sahiplerinin ticari markalarıdır.', copyright: '© {year} Analitik İşler',
  },
};

// Turkish: glossary, engines, recommendations and drafts, report.
export const reference = {
  glossary: {
    metrics: {
      visibilityScore: { term: 'Görünürlük skoru', short: 'Sizden bahseden yapay zekâ yanıtlarının oranı, 0-100.', long: 'Bu dönemde, filtrenizdeki motor ve sorularda markanızı en az bir kez anan yanıtların yüzdesi. Görünürlük 42 ise her 100 yanıttan 42’sinde adınız geçiyor demektir. Anılıp anılmadığınızı ölçer, kaç kez ya da nasıl anıldığınızı hesaba katmaz.' },
      shareOfVoice: { term: 'Ses payı', short: 'Sizin ve izlenen rakiplerin toplam anılmaları içindeki payınız.', long: 'Bütün yanıtlarda markanızın ve izlediğiniz rakiplerin anılmaları sayılır. Ses payı bu toplamdaki payınızdır. Herkesin anıldığı sorularda bile konuşmada kimin öne çıktığını gösterir.' },
      avgPosition: { term: 'Ortalama sıra', short: 'Anıldığınızda izlenen markalar arasında kaçıncı sırada olduğunuz. Düşük olması iyidir.', long: 'Sizden bahseden her yanıtta izlenen markaların ilk geçiş sırası kaydedilir. #1, ilk sizin anıldığınız anlamına gelir. Ortalama yalnızca anıldığınız yanıtlardan hesaplanır, bu yüzden görünürlükle birlikte okuyun.' },
      sentiment: { term: 'Duygu', short: 'Yanıtlar sizi ne kadar olumlu anlatıyor: 0 olumsuz, 50 nötr, 100 olumlu.', long: 'Her anılmanın çevresindeki metin olumlu, nötr ya da olumsuz olarak puanlanır ve 0-100 ölçeğinde ortalaması alınır. Puanın arkasındaki cümleyi görmek için herhangi bir yanıtı açın.' },
      mentions: { term: 'Anılma', short: 'Bu dönemde markanızın adının geçtiği yanıtlar.', long: 'Adınızın geçtiği her yanıt, içinde kaç kez geçerseniz geçin bir kez sayılır. Yanıt sayısı farklı dönemleri karşılaştırmak için görünürlüğü kullanın.' },
      citations: { term: 'Atıf', short: 'Yapay zekâ yanıtlarının sitenizdeki bir sayfayı kaynak gösterme sayısı.', long: 'Atıf, yanıtın bağlantı verdiği ya da kaynak gösterdiği sayfadır. Bu sayı yalnızca kendi alan adınızı kapsar. Rakip ve üçüncü taraf atıfları için Kaynaklar’a bakın.' },
      delta: { term: 'Değişim', short: 'Aynı uzunluktaki önceki döneme göre fark.', long: 'Oranlar puan olarak değişir (+6 puan), sayılar kendi biriminde. Çizgi işareti değişim olmadığını değil, önceki dönem için veri bulunmadığını gösterir.' },
      diagnosisScore: { term: 'Genel etken skoru', short: 'Beş etkendeki birleşik skorunuz, 0-100.', long: 'İçerik kapsamı, içerik kalitesi, kaynak otoritesi, teknik uyum ve duyguyu birleştirir. Liderle karşılaştırın, sonra farkın en büyük olduğu etkeni açın.' },
      readinessScore: { term: 'Uyum skoru', short: 'Sitenizin yapay zekâ uyum denetimlerini ne ölçüde geçtiği, 0-100.', long: 'Her denetim, botların sayfaya ulaşmasını, okumasını ve kaynak göstermesini ne kadar etkilediğine göre ağırlıklandırılır. Kalınan denetimler uyarılardan daha çok puan düşürür.' },
    },
    concepts: {
      prompt: { term: 'Soru', short: 'Asistanlara sizin için, bir alıcının soracağı biçimde sorulan soru.', long: 'İzleme sorular üzerinden yapılır. Her kontrolde etkin sorular seçili motorlara gönderilir ve yanıtlar kaydedilir. İyi bir soru pazarlamacının değil, alıcının ağzından çıkmış gibidir.' },
      answer: { term: 'Yanıt', short: 'Bir asistanın bir soruya verdiği tek yanıt.', long: 'Her yanıt bütünüyle saklanır: adı geçen markalar ve sırası, her anılmanın tonu, gösterilen kaynaklar. ai visibility’deki her rakam yanıtlara bağlanır.' },
      check: { term: 'Kontrol', short: 'Bütün etkin soruların seçili motorlara bir kez gönderilmesi.', long: 'Kontroller takviminize göre ya da siz başlatınca çalışır. Yanıtlar günden güne değişir, bu yüzden birkaç kontrole yayılan eğilim tek bir sonuçtan daha anlamlıdır.' },
      lostPrompt: { term: 'Kaybedilen soru', short: 'Bir rakibin anıldığı, sizin anılmadığınız soru.', long: 'Alıcılar bu sorularda başkasını duyuyor. Teşhis sayfası her birinde kimin öne geçtiğini ve yanıtın arkasındaki kaynakları gösterir.' },
      citation: { term: 'Atıf', short: 'Yanıtın bağlantı verdiği ya da kaynak gösterdiği sayfa.', long: 'Web’de arama yapan motorlar kullandıkları sayfaları kaynak gösterir. Atıflar yanıtı hangi sitelerin biçimlendirdiğini ve hangilerinde yer almanız gerektiğini gösterir.' },
      brandMentionRate: { term: 'Anılma oranınız', short: 'Bu kaynağı gösteren yanıtların ne kadarında adınızın geçtiği.', long: 'Çok atıf alan ama oranı düşük bir kaynak açık demektir: yapay zekâ ona güveniyor, o ise sizden bahsetmiyor. Tanıtım için en iyi hedefler çoğunlukla bunlardır.' },
      verifiedVisit: { term: 'Doğrulanmış ziyaret', short: 'Ziyaretin IP’si, işleticinin bu bot için yayımladığı aralıkta.', long: 'User agent’a herkes “GPTBot” yazabilir. Doğrulanmış ziyaretler işleticinin listelediği IP’lerden gelir. Doğrulanmamış ziyaretler yalnızca user agent bilgisine göre tanınır.' },
      missedPages: { term: 'Kaçırılan sayfalar', short: 'Site haritanızda olup bu dönemde hiçbir yapay zekâ botunun açmadığı sayfalar.', long: 'Botların hiç okumadığı bir sayfadan yanıtlar da yararlanamaz. robots.txt kurallarına, iç bağlantılara ve sayfanın JavaScript olmadan açılıp açılmadığına bakın.' },
    },
    sourceTypes: {
      own: { term: 'Sizin kaynaklarınız', short: 'Yapay zekâ yanıtlarının kaynak gösterdiği, sitenizdeki sayfalar.', long: 'Alan adınıza yapılan atıflar, yapay zekânın bilgiyi doğrudan sizden aldığını gösterir. Bu pay genellikle açık yazılmış karşılaştırma, fiyat ve SSS sayfalarıyla yükselir.' },
      competitor: { term: 'Rakip kaynakları', short: 'Yanıtların kaynak gösterdiği, izlenen bir rakibin sitesindeki sayfalar.', long: 'Yapay zekâ rakibin sayfasını kaynak gösterdiğinde çoğunlukla onun anlatımını da tekrarlar. Hangi sayfalarının kaynak gösterildiğine ve sizde karşılığı olup olmadığına bakın.' },
      third_party: { term: 'Üçüncü taraf kaynaklar', short: 'İzlenen hiçbir markaya ait olmayan siteler: inceleme, medya, forum, dizin.', long: 'Atıfların çoğu genellikle bunlara yapılır. Buralarda listelenmek, incelenmek ya da konuşulmak, yapay zekânın söylediklerini değiştirmenin en kestirme yollarından biridir.' },
    },
    tiers: {
      must_win: { term: 'Kritik soru', short: 'Satın almaya en yakın sorular: “startup’lar için en iyi CRM” gibi.', long: 'Kısa listeyi belirleyen az sayıdaki soru. Bunları kaybetmek satış fırsatı kaybettirir. Bu grubu küçük tutun ve önce ona bakın.' },
      core: { term: 'Temel soru', short: 'Alıcıların araştırırken sorduğu gündelik kategori soruları.', long: 'İzlemenizin büyük kısmı. Yapay zekânın sizi kategorinin doğal bir parçası olarak görüp görmediğini gösterir.' },
      foundational: { term: 'Genel soru', short: 'Kategoriyi tanıtan geniş, erken aşama sorular.', long: 'Yolun başındaki sorulardır, marka anma olasılığı daha düşüktür. Yapay zekânın kategoriyi hangi kaynak ve fikirlerle ilişkilendirdiğini görmek için işe yarar.' },
    },
    intents: {
      discovery: { term: 'Keşif', short: 'Yapay zekâdan öneri isteyen açık uçlu sorular. “Startup’lar için en iyi CRM”.', long: 'Alıcının henüz kısa listesi yok. Burada anılmak sizi o listeye sokar.' },
      comparison: { term: 'Karşılaştırma', short: 'Birebir karşılaştırma soruları. “Acme mi Globex mi?”', long: 'Alıcı adı belli seçenekler arasında karar veriyor. Karşılaştırma sayfaları ve adil, somut ifadeler burada ağırlık taşır.' },
      alternatives: { term: 'Alternatifler', short: 'Kullandığı ürünü değiştirmek isteyen alıcılar. “Globex alternatifleri”.', long: 'Rakibin memnun olmayan müşterilerini kazanma fırsatı. Yapay zekâ bu sorularda inceleme sitelerine ve liste yazılarına dayanma eğilimindedir.' },
      how_to: { term: 'Nasıl yapılır', short: 'Yanıtında bir ürünün de yer alabileceği iş soruları.', long: 'Alıcı bir işi halletmek istiyor. Yararlı rehberler ve belgeler, satış dili olmadan da burada anılmanızı sağlar.' },
      branded: { term: 'Markalı', short: 'Doğrudan sizi soran sorular. “Acme küçük ekipler için iyi mi?”', long: 'Adınızla sorulduğunda yapay zekânın sizi nasıl anlattığını gösterir: doğruluk, ton ve sizinle ilgili güvendiği kaynaklar.' },
    },
    drivers: {
      content_coverage: { term: 'İçerik kapsamı', short: 'Alıcıların sorduğu soruları yanıtlayan sayfalarınız var mı.', long: 'Siteniz sorularınızdaki konuları ne kadar kapsıyor: karşılaştırma, alternatifler, kullanım alanları, fiyat. Kapsam düşükse yapay zekâ sizden alıntılayacak bir şey bulamaz ve başkasını alıntılar.' },
      content_quality: { term: 'İçerik kalitesi', short: 'Sayfalarınız ne kadar alıntılanabilir: somut, güncel, düzenli.', long: 'Net yanıtlar, somut bilgiler, yakın tarihler, başlıklar ve listeler bir sayfayı alıntılamayı kolaylaştırır. Zayıf ya da muğlak sayfalar, aramada üst sırada olsa bile atlanır.' },
      source_authority: { term: 'Kaynak otoritesi', short: 'Güvenilen üçüncü taraf siteler sizi ne sıklıkta anıyor ya da listeliyor.', long: 'Yanıtlar inceleme sitelerine, yayınlara, forumlara ve dizinlere dayanır. Bu kaynaklar sizi değil rakiplerinizi anıyorsa yanıt da öyle olur. Bu etken üçüncü taraf görünürlüğünüzü liderinkiyle karşılaştırır.' },
      technical_readiness: { term: 'Teknik uyum', short: 'Yapay zekâ botları sitenize ulaşıp okuyabiliyor, anlayabiliyor mu.', long: 'Botlara yönelik robots.txt kuralları, llms.txt, yapısal veri, sunucuda oluşturulan içerik ve yanıt süreleri. Yapay zekâ uyum denetiminize dayanır.' },
      sentiment: { term: 'Duygu', short: 'Liderle karşılaştırıldığında yapay zekâ sizi ne kadar olumlu anlatıyor.', long: 'Olumsuz ya da isteksiz bir anlatım, anılsanız bile önerilme olasılığınızı düşürür. Olumsuz yanıtların hangi kaynaklara dayandığına bakın.' },
    },
    modes: {
      simulated: { term: 'Simülasyon', short: 'Üretilmiş örnek yanıtlar. Gerçek yanıtlar için Ayarlar’dan API anahtarı ekleyin.', long: 'API anahtarı olmayan bir motor, aynı soru ve gün için hep aynı olan gerçekçi örnek yanıtlar döndürür. ai visibility’yi tanımak ve izlemeyi kurmak için kullanın. Bu veriler her zaman “Simülasyon” etiketi taşır.' },
      live: { term: 'Canlı', short: 'Motorun API’sinden, sizin anahtarınızla alınan gerçek yanıtlar.', long: 'ai visibility her motorun API’sini çağırır, motor destekliyorsa web araması da açıktır. Yanıt ve atıflar kaydedilir. API yanıtları, kişiselleştirme ve kendi ayarları olan son kullanıcı uygulamalarından farklı olabilir.' },
    },
    agentCategories: {
      training: { term: 'Eğitim botları', short: 'Yapay zekâ modellerini eğitmek için sayfa toplar. GPTBot, ClaudeBot, CCBot.', long: 'Okudukları, modellerin ileriki sürümlerde sizin hakkınızda bildiklerini etkileyebilir. Bunları engellemek sizi yapay zekâ aramasından çıkarmaz, orada ayrı botlar çalışır.' },
      search: { term: 'Yapay zekâ arama botları', short: 'Asistanların aradığı dizinleri oluşturur. OAI-SearchBot, PerplexityBot.', long: 'Asistanların web’de ararken hangi sayfalarınızı bulup kaynak gösterebileceğini bunlar belirler. Engellemek genellikle daha az atıf demektir.' },
      user_fetch: { term: 'Kullanıcı istekleri', short: 'Biri asistana sorduğu için sayfayı o anda açar.', long: 'ChatGPT-User, Perplexity-User ve Claude-User, birinin sorusu için sayfanız o anda gerektiğinde gelir. Bir insanın sizi yapay zekâ üzerinden okuduğuna dair en yakın işaret budur.' },
      agent: { term: 'Yapay zekâ ajanları', short: 'Kullanıcı adına sitelerde gezinip işlem yapar. ChatGPT agent gibi.', long: 'Ajanlar bir insan gibi tıklar, okur ve form doldurur. Asistanlar yanıt vermenin yanında iş yapmaya da başladıkça sayıları artacaktır.' },
      search_engine: { term: 'Arama motorları', short: 'Googlebot ve Bingbot gibi klasik botlar. Dizinleri birçok yanıtı besler.', long: 'Asistanların bir kısmı yanıtlarını Google ya da Bing sonuçlarına dayandırır. Bu yüzden klasik arama taraması yapay zekâ görünürlüğü için hâlâ önemlidir.' },
      seo_tool: { term: 'SEO araçları', short: 'AhrefsBot ve SemrushBot gibi SEO ve veri araçlarının botları.', long: 'Yapay zekâ asistanı değillerdir ama günlüklerde sık görülür. Bot sayılarınızı şişirmemesi için ayrı gösterilir.' },
    },
    site: {
      aiReferral: { term: 'Yapay zekâ yönlendirmesi', short: 'Yapay zekâ yanıtındaki bir bağlantıya tıklayan kişinin ziyareti.', long: 'Yönlendiren adres ya da utm_source, chatgpt.com veya perplexity.ai gibi bilinen bir asistansa ziyaret böyle sayılır. Bazı asistanlar yönlendiren bilgisini gizler, gerçek sayı büyük olasılıkla daha yüksektir.' },
      llmsTxt: { term: 'llms.txt', short: '/llms.txt adresinde, sitenizin seçilmiş haritasını veren bir Markdown dosyası.', long: 'Önerilen bir uygulama: kim olduğunuzun kısa özeti ve en yararlı sayfalarınızın bağlantıları. Henüz her bot okumuyor ama eklemesi ve güncel tutması kolay.' },
      robotsAiRules: { term: 'robots.txt yapay zekâ kuralları', short: 'robots.txt’te belirli yapay zekâ botlarına adıyla izin veren ya da engelleyen satırlar.', long: 'Her işletici, uyduğu user agent adlarını yayımlar: GPTBot, ClaudeBot gibi. Eğitimi engelleyip yapay zekâ aramasına izin verebilirsiniz. Büyük işleticiler botlarının bu kurallara uyduğunu söylüyor.' },
      structuredData: { term: 'Yapısal veri', short: 'Sayfanın ne olduğunu ve kiminle ilgili olduğunu makinelere anlatan Schema.org JSON-LD.', long: 'Organization, Product ve FAQPage işaretlemeleri botlara kesin bilgi verir: adınız, ne sattığınız, fiyatlar, yanıtlar. Yapay zekânın sizi doğru anlatmasına yardımcı olur.' },
      ssrContent: { term: 'Sunucuda oluşturulan içerik', short: 'JavaScript çalışmadan önce HTML’de hazır olan metin.', long: 'Yapay zekâ botlarının çoğu JavaScript çalıştırmaz. İçeriğiniz ancak komut dosyaları yüklenince görünüyorsa boş bir sayfa görebilirler.' },
    },
  },

  engines: {
    chatgpt: { name: 'ChatGPT', vendor: 'OpenAI', note: 'Satın alma sorularının çoğunda web’de arar ve kullandığı sayfaları kaynak gösterir.' },
    claude: { name: 'Claude', vendor: 'Anthropic', note: 'Soru gerektirdiğinde web’de arar ve yanıtın dayandığı sayfaları kaynak gösterir.' },
    gemini: { name: 'Gemini', vendor: 'Google', note: 'Google Arama’ya dayanır, bu yüzden Google’da iyi durumdaki sayfalar daha çok kaynak gösterilir.' },
    perplexity: { name: 'Perplexity', vendor: 'Perplexity', note: 'Önce arar. Neredeyse her yanıtta güncel web kaynağı gösterir, taze sayfalar önemlidir.' },
    grok: { name: 'Grok', vendor: 'xAI', note: 'Web sonuçlarının yanında X gönderilerinden de yararlanabilir, sosyal medyadaki konuşmalar yanıtı etkileyebilir.' },
    deepseek: { name: 'DeepSeek', vendor: 'DeepSeek', note: 'Atıfsız izlenir. Yanıtlar eğitim verisine dayanır, uzun süredir yayında olan içerik önemlidir.' },
    modeLive: 'Canlı · {model}', modeSimulated: 'Simülasyon', count: { one: '1 motor', other: '{count} motor' },
  },

  recommendations: {
    category: { content: 'İçerik', technical: 'Teknik', sources: 'Kaynaklar', reputation: 'İtibar', crawlers: 'Botlar' },
    impact: { high: 'Yüksek etki', medium: 'Orta etki', low: 'Düşük etki' },
    impactShort: { high: 'Yüksek', medium: 'Orta', low: 'Düşük' },
    effort: { low: 'Az zahmet', medium: 'Orta zahmet', high: 'Çok zahmet' },
    effortShort: { low: 'Az', medium: 'Orta', high: 'Çok' },
    quickWin: 'Hızlı kazanım', quickWinTooltip: 'Etkisi yüksek, zahmeti az. Buradan başlayın.',
    status: { open: 'Açık', in_progress: 'Sürüyor', done: 'Tamamlandı', dismissed: 'Yok sayıldı' },
    statusActions: { start: 'Başla', done: 'Tamamla', dismiss: 'Yok say', reopen: 'Yeniden aç' },
    priority: 'Öncelik {priority}', generate: 'Ajana yazdır', generating: 'Yazılıyor…', generated: 'Taslak hazır. Kullanmadan önce inceleyin.', generateFailed: 'Taslak yazılamadı. Yeniden deneyin ya da şablonla başlayın.',
    viewDraft: 'Taslağı incele', humanInLoop: 'Sizin onayınız olmadan hiçbir şey yayına girmez. Taslaklar siz onaylayana, kopyalayana ya da indirene kadar burada bekler.', humanInLoopShort: 'Onayınız olmadan hiçbir şey yayına girmez.',
    drafts: {
      kind: { llms_txt: 'llms.txt', comparison_page: 'Karşılaştırma sayfası', faq_page: 'SSS sayfası', content_brief: 'İçerik brifi', robots_txt: 'robots.txt kuralları', schema_jsonld: 'Schema işaretlemesi', outreach_email: 'Tanıtım e-postası' },
      kindDescription: {
        llms_txt: 'Asistanlar için sitenizin seçilmiş haritası, /llms.txt için hazır.', comparison_page: 'Sizi geride bırakan bir rakiple adil ve somut karşılaştırma sayfası.',
        faq_page: 'Alıcıların yapay zekâya sorduğu soruların alıntılanmaya uygun yanıtları.', content_brief: 'Kaybettiğiniz bir soruyu karşılayacak sayfanın ana hatları.',
        robots_txt: 'Mevcut robots.txt dosyanızı bozmayan yapay zekâ botu kuralları.', schema_jsonld: 'Organization, Product ya da FAQPage için JSON-LD.', outreach_email: 'Yapay zekânın sık kaynak gösterdiği ama sizden bahsetmeyen bir siteye kısa öneri.',
      },
      status: { draft: 'Taslak', approved: 'Onaylandı', published: 'Yayımlandı', dismissed: 'Yok sayıldı' },
      mode: { llm: 'Ajan yazdı', template: 'Şablondan', templateNote: 'API anahtarı olmadığı için bu taslak şablondan hazırlandı. Markanıza özel taslak için Ayarlar’dan anahtar ekleyin.' },
      columns: { title: 'Taslak', kind: 'Tür', status: 'Durum', updated: 'Güncelleme' },
      editor: {
        edit: 'Düzenle', preview: 'Önizleme', save: 'Değişiklikleri kaydet', approve: 'Taslağı onayla', approved: 'Onaylandı. Yayına almak için kopyalayın ya da indirin.', copy: 'Kopyala', copied: 'Kopyalandı',
        download: 'İndir: {file}', markPublished: 'Yayımlandı olarak işaretle', markPublishedHelp: 'ai visibility sitenizi değiştirmez. Siz yayına aldıktan sonra işaretleyin.', regenerate: 'Yeniden yazdır', dismiss: 'Taslağı yok say',
        delete: 'Taslağı sil', approveFirst: 'Kopyalamak ya da indirmek için taslağı onaylayın.', reapprove: 'Düzenlemeden sonra kopyalamak ya da indirmek için yeniden onaylayın.', emailNote: 'ai visibility e-posta göndermez. Metni kendi e-posta programınıza kopyalayın.',
      },
      deleteDialog: { title: 'Bu taslak silinsin mi?', body: 'Geri getirilemez. Bağlı olduğu aksiyon açık kalır.', confirm: 'Taslağı sil', cancel: 'Taslağı tut' },
    },
  },

  reports: {
    cover: { overline: 'Yapay zekâ görünürlük özeti', title: '{brand}', range: '{from} - {to}' },
    headline: {
      improving: 'Görünürlük {delta} puan artarak {score} oldu. {brand} markasının yanıtlardaki oranı artık {visibility}.', declining: 'Görünürlük {delta} puan düşerek {score} oldu. En çok kazanan: {competitor}.',
      flat: 'Görünürlük {score} düzeyinde sabit. Lider hâlâ {leader}, {leaderVisibility}.', leading: 'Görünürlük {score}, izlenen bütün rakiplerin önünde. En yakını {runnerUp}, {runnerUpVisibility}.',
      firstPeriod: 'İzlemenin ilk {days} gününde görünürlük {score}.',
    },
    subline: {
      engines: 'En güçlü motor {engine} ({visibility}), en zayıf motor {weakEngine} ({weakVisibility}).', lostPrompts: { one: '1 kritik soru rakibe kaptırıldı.', other: '{count} kritik soru rakiplere kaptırıldı.' },
      crawlers: 'Yapay zekâ botları {visits} ziyaret yaptı, başı çeken {operator}.',
    },
    sections: {
      summary: 'Özet', highlights: 'Kazanımlar', risks: 'Riskler', scorecard: 'Karne', visibilityTrend: 'Zaman içinde görünürlük', competitors: 'Rakipler', engines: 'Motora göre', drivers: 'Rakipler neden önde',
      lostPrompts: 'Kaybettiğiniz sorular', pages: 'En çok kaynak gösterilen sayfalar', actions: 'Bu haftanın öncelikli aksiyonları', crawlers: 'Yapay zekâ botları', methodology: 'Nasıl ölçüldü',
    },
    pages: {
      note: 'Kendi siteniz dışındaki sayfalar. Adı geçenler sayfanın kendisi okunarak belirlendi.', page: 'Sayfa', answers: 'Kaynak gösteren yanıt', names: 'Adı geçenler', you: 'Siz', notYou: 'Siz yoksunuz',
      unread: 'Okunamadı', nobody: 'İzlenen marka yok',
    },
    emptyHighlights: 'Bu dönemde belirgin bir kazanım yok.', emptyRisks: 'Bu dönemde yeni risk yok.',
    methodology: '{from} - {to} arasında {engines} motorda {prompts} soruya verilen {responses} yanıta dayanır.',
    simulatedNote: 'API anahtarı olmayan motorların simülasyon yanıtlarını da içerir. Bu rakamlar örnek niteliğindedir.', footer: 'ai visibility ile hazırlandı, {date}. Her rakam uygulamada arkasındaki yanıtlara bağlanır.',
  },
};

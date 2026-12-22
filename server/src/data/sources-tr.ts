// Sites AI assistants plausibly cite for buyers in Turkey, per industry (ids from data/sources.ts), with Turkish keywords
// for industries typed in Turkish. Weights are relative citation likelihood (0..1), an editorial estimate.

export interface LocalIndustry {
  /** ASCII-folded word starts ("sigorta" also matches "sigortası"). */
  keywords: string[];
  domains: [domain: string, title: string, weight: number][];
}

/** Cited across categories. */
export const TR_BASE: LocalIndustry['domains'] = [
  ['sikayetvar.com', 'Şikayetvar', 0.8],
  ['eksisozluk.com', 'Ekşi Sözlük', 0.6],
  ['kizlarsoruyor.com', 'KızlarSoruyor', 0.3],
  ['hurriyet.com.tr', 'Hürriyet', 0.35],
  ['milliyet.com.tr', 'Milliyet', 0.3],
  ['ntv.com.tr', 'NTV', 0.25],
  ['onedio.com', 'Onedio', 0.3],
];

const SHOPPING: LocalIndustry['domains'] = [
  ['trendyol.com', 'Trendyol', 0.7],
  ['hepsiburada.com', 'Hepsiburada', 0.65],
  ['akakce.com', 'Akakçe', 0.5],
  ['cimri.com', 'Cimri', 0.45],
  ['n11.com', 'n11', 0.35],
  ['amazon.com.tr', 'Amazon Türkiye', 0.4],
];
const TECH_PRESS: LocalIndustry['domains'] = [
  ['donanimhaber.com', 'DonanımHaber', 0.65],
  ['technopat.net', 'Technopat', 0.6],
  ['shiftdelete.net', 'ShiftDelete.Net', 0.55],
  ['webtekno.com', 'Webtekno', 0.5],
  ['chip.com.tr', 'CHIP Online', 0.4],
];
const BUSINESS_TECH: LocalIndustry['domains'] = [
  ['webrazzi.com', 'Webrazzi', 0.7],
  ['egirisim.com', 'egirişim', 0.5],
  ['donanimhaber.com', 'DonanımHaber', 0.35],
  ['r10.net', 'R10', 0.3],
];

export const TR_INDUSTRIES: Record<string, LocalIndustry> = {
  saas: { keywords: ['yazilim', 'bulut', 'uygulama', 'girisim'], domains: BUSINESS_TECH },
  project_management: { keywords: ['proje yonetim', 'gorev yonetim', 'is takip'], domains: BUSINESS_TECH },
  crm: { keywords: ['musteri iliskileri', 'musteri yonetim', 'satis yonetim'], domains: BUSINESS_TECH },
  martech: {
    keywords: ['pazarlama', 'reklam', 'dijital ajans', 'sosyal medya'],
    domains: [['webrazzi.com', 'Webrazzi', 0.6], ['pazarlamasyon.com', 'Pazarlamasyon', 0.55], ['mediacat.com', 'MediaCat', 0.5], ['r10.net', 'R10', 0.4]],
  },
  ecommerce: { keywords: ['e ticaret', 'eticaret', 'online magaza', 'pazaryeri', 'perakende'], domains: [...SHOPPING, ['webrazzi.com', 'Webrazzi', 0.55]] },
  fintech: {
    keywords: ['banka', 'kredi', 'finans', 'yatirim', 'odeme', 'muhasebe', 'borsa'],
    domains: [
      ['hangikredi.com', 'HangiKredi', 0.8], ['enuygun.com', 'Enuygun', 0.5], ['bloomberght.com', 'Bloomberg HT', 0.5], ['webrazzi.com', 'Webrazzi', 0.45],
      ['dunya.com', 'Dünya', 0.35], ['ekonomist.com.tr', 'Ekonomist', 0.35], ['bddk.org.tr', 'BDDK', 0.3], ['tcmb.gov.tr', 'TCMB', 0.3],
    ],
  },
  travel: {
    keywords: ['seyahat', 'turizm', 'otel', 'tatil', 'ucak bilet', 'havayolu'],
    domains: [
      ['enuygun.com', 'Enuygun', 0.6], ['obilet.com', 'obilet', 0.5], ['etstur.com', 'ETS Tur', 0.5], ['tatilsepeti.com', 'Tatilsepeti', 0.45],
      ['neredekal.com', 'Neredekal', 0.4], ['gezimanya.com', 'Gezimanya', 0.35],
    ],
  },
  health: {
    keywords: ['saglik', 'hastane', 'klinik', 'doktor', 'beslenme', 'dis hekim', 'estetik cerrah'],
    domains: [
      ['doktortakvimi.com', 'DoktorTakvimi', 0.65], ['acibadem.com.tr', 'Acıbadem', 0.6], ['memorial.com.tr', 'Memorial', 0.55],
      ['doktorsitesi.com', 'Doktorsitesi', 0.5], ['medicalpark.com.tr', 'Medical Park', 0.5], ['florence.com.tr', 'Florence Nightingale', 0.35],
      ['saglik.gov.tr', 'T.C. Sağlık Bakanlığı', 0.35],
    ],
  },
  hr: {
    keywords: ['insan kaynaklari', 'ise alim', 'istihdam', 'bordro', 'kariyer', 'personel'],
    domains: [['kariyer.net', 'Kariyer.net', 0.75], ['yenibiris.com', 'Yenibiris', 0.4], ['eleman.net', 'Eleman.net', 0.35], ['webrazzi.com', 'Webrazzi', 0.35]],
  },
  education: {
    keywords: ['egitim', 'okul', 'universite', 'kurs', 'ogrenci', 'dershane'],
    domains: [['yokatlas.yok.gov.tr', 'YÖK Atlas', 0.5], ['btkakademi.gov.tr', 'BTK Akademi', 0.45], ['iienstitu.com', 'İstanbul İşletme Enstitüsü', 0.3]],
  },
  automotive: {
    keywords: ['otomotiv', 'otomobil', 'araba', 'arac kirala', 'oto '],
    domains: [['arabam.com', 'arabam.com', 0.75], ['sahibinden.com', 'sahibinden.com', 0.6], ['donanimhaber.com', 'DonanımHaber', 0.45], ['arabalar.com.tr', 'Arabalar.com.tr', 0.35]],
  },
  electronics: { keywords: ['elektronik', 'telefon', 'bilgisayar', 'beyaz esya', 'kulaklik'], domains: [...TECH_PRESS, ['epey.com', 'Epey', 0.6], ...SHOPPING] },
  food: {
    keywords: ['gida', 'yemek', 'restoran', 'icecek', 'kahve'],
    domains: [['nefisyemektarifleri.com', 'Nefis Yemek Tarifleri', 0.6], ['yemek.com', 'Yemek.com', 0.55], ['lezzet.com.tr', 'Lezzet', 0.35], ['yemeksepeti.com', 'Yemeksepeti', 0.35]],
  },
  cybersecurity: { keywords: ['siber guvenlik', 'bilgi guvenlig', 'antivirus'], domains: [...TECH_PRESS.slice(0, 3), ['usom.gov.tr', 'USOM', 0.35], ['webrazzi.com', 'Webrazzi', 0.3]] },
  devtools: { keywords: ['yazilim gelistir', 'barindirma', 'sunucu'], domains: [['r10.net', 'R10', 0.5], ['technopat.net', 'Technopat', 0.45], ['webrazzi.com', 'Webrazzi', 0.35]] },
  insurance: {
    keywords: ['sigorta', 'kasko', 'emeklilik'],
    domains: [['sigortam.net', 'Sigortam.net', 0.8], ['hangikredi.com', 'HangiKredi', 0.6], ['koalay.com', 'Koalay', 0.45], ['tsb.org.tr', 'Türkiye Sigorta Birliği', 0.4], ['ekonomist.com.tr', 'Ekonomist', 0.3]],
  },
  real_estate: {
    keywords: ['emlak', 'gayrimenkul', 'konut', 'kiralik'],
    domains: [['sahibinden.com', 'sahibinden.com', 0.75], ['hepsiemlak.com', 'Hepsiemlak', 0.7], ['emlakjet.com', 'Emlakjet', 0.6], ['endeksa.com', 'Endeksa', 0.5], ['hangikredi.com', 'HangiKredi', 0.35]],
  },
  beauty_fashion: {
    keywords: ['guzellik', 'kozmetik', 'cilt bakim', 'moda', 'giyim', 'ayakkabi', 'parfum'],
    domains: [['trendyol.com', 'Trendyol', 0.7], ['kizlarsoruyor.com', 'KızlarSoruyor', 0.5], ['gratis.com', 'Gratis', 0.5], ['watsons.com.tr', 'Watsons', 0.45], ['hepsiburada.com', 'Hepsiburada', 0.45], ['elle.com.tr', 'ELLE Türkiye', 0.35], ['vogue.com.tr', 'Vogue Türkiye', 0.35]],
  },
};

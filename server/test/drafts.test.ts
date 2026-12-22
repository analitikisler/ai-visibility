// Drafts made from a template (no API key) follow the project's language.
import './setup.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayOf, id, insert, nowIso } from '../src/db/index.ts';
import { withLang } from '../src/lib/lang.ts';
import { createDraft } from '../src/services/drafts.ts';
import { createProject, listPrompts } from '../src/services/projects.ts';
import { seedDemo } from '../src/services/seed.ts';
import type { DraftKind } from '../../shared/types.ts';

const KINDS: DraftKind[] = ['llms_txt', 'robots_txt', 'schema_jsonld', 'comparison_page', 'faq_page', 'content_brief', 'outreach_email'];

test("drafts without an API key are written in the project's language, whatever the interface's", async () => {
  const demo = seedDemo();
  for (const kind of KINDS) {
    const params: Record<string, string> = kind === 'outreach_email' ? { domain: 'forbes.com' } : {};
    // The English project first, with a Turkish interface.
    const en = await withLang('tr', () => createDraft(demo, { kind, params }));
    assert.doesNotMatch(en.title + en.body, /[ğışİŞĞ]/, `${kind}: Turkish in an English draft`);
    for (const site of kind === 'outreach_email' ? ['forbes.com', 'g2.com'] : ['']) {
      const tr = await createDraft({ ...demo, language: 'tr', description: 'Destek ekipleri için yardım masası yazılımı.' }, { kind, params: site ? { domain: site } : {} });
      assert.equal(tr.mode, 'template');
      // Quoted questions, answers and page titles, addresses, code and the demo's own English data taken out.
      let own = `${tr.title}\n${tr.body}`.replace(/"[^"\n]*"/g, '').replace(/https?:\S+/g, '').replace(/<[^>]*>/g, '').replace(/^(?:# )?(?:User-agent|Allow|Disallow|Sitemap): .*$/gm, '').replace(/^#+ .*\?$/gm, '');
      for (const p of listPrompts(demo.id)) own = own.replaceAll(p.topic || '-', '');
      own = own.replace(/^- \[[^\]]*\].*$/gm, '').replaceAll(demo.industry, '').replaceAll('ai visibility', '');
      assert.deepEqual(own.match(/\b(?:the|and|with|your|for|from|page|pages|answers?|questions?|draft|cited|updated|names|pricing|Subject|Thanks|visibility)\b/gi) ?? [], [], `${kind} ${site}`);
      assert.doesNotMatch(own, /[—–]/, kind);
      assert.match(own, kind === 'schema_jsonld' ? /yapısal veri/ : /[ğışİçöü]/);
    }
  }
});

test('a Turkish site: its sections are recognized and addresses keep their letters readable', async () => {
  const p = createProject({ name: 'Çığır Ürün', domain: 'cigir.test', language: 'tr', competitors: [{ name: 'Öz Işık', domain: 'ozisik.test' }], prompts: [{ text: 'en iyi ürün' }] });
  for (const path of ['/fiyatlandirma', '/hakkimizda', '/%C3%BCr%C3%BCnler', '/yardim/kurulum']) {
    insert('bot_events', { id: id('evt'), project_id: p.id, agent_id: 'gptbot', agent_name: 'GPTBot', operator: 'OpenAI', category: 'training', path, status: 200, user_agent: 'GPTBot', ip: '', ts: nowIso(), day: dayOf(), source: 'ingest', verified: 0 });
  }
  const llms = (await createDraft(p, { kind: 'llms_txt' })).body;
  assert.match(llms, /## Ürün\n[\s\S]*\[Fiyatlar\]\(https:\/\/cigir\.test\/fiyatlandirma\)[\s\S]*## Belgeler[\s\S]*## Şirket\n\n- \[Hakkımızda\]/);
  const page = await createDraft(p, { kind: 'comparison_page' });
  assert.equal(page.meta.url, 'https://cigir.test/karsilastirma/cigir-urun-oz-isik');
  assert.match(page.body, /https:\/\/cigir\.test\/fiyatlandirma/);
});

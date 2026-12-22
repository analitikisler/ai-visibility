import { Languages } from 'lucide-react';
import { IconButton, Menu } from '@/components/ui';
import { copy } from '@/content/copy';
import { lang, LANGS, setLang } from '@/lib/lang';

/** Interface language menu; choosing another one reloads the page. */
export function LanguageMenu() {
  const label = copy.app.language.label;
  return (
    <Menu
      label={label}
      align="end"
      className="min-w-36"
      items={LANGS.map((l) => ({ key: l.id, label: l.name, selected: lang === l.id, onSelect: () => setLang(l.id) }))}
      trigger={(props) => <IconButton {...props} icon={Languages} label={`${label}: ${LANGS.find((l) => l.id === lang)?.name}`} />}
    />
  );
}

'use client';

import { CodeBlockLowlight, lowlight } from '@jotion/editor';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { cn } from '@jotion/ui';
import { Check, ChevronDown, Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { autoFocusSearch } from '@/lib/touch';

/** Sprachen im Auswahlmenü (Namen wie bei lowlight, Mermaid zusätzlich mit Vorschau). */
export const CODE_LANGUAGES: [id: string, label: string][] = [
  ['plaintext', 'Plain Text'],
  ['bash', 'Bash'],
  ['c', 'C'],
  ['cpp', 'C++'],
  ['csharp', 'C#'],
  ['css', 'CSS'],
  ['diff', 'Diff'],
  ['go', 'Go'],
  ['graphql', 'GraphQL'],
  ['xml', 'HTML/XML'],
  ['ini', 'INI/TOML'],
  ['java', 'Java'],
  ['javascript', 'JavaScript'],
  ['json', 'JSON'],
  ['kotlin', 'Kotlin'],
  ['less', 'Less'],
  ['lua', 'Lua'],
  ['makefile', 'Makefile'],
  ['markdown', 'Markdown'],
  ['mermaid', 'Mermaid'],
  ['objectivec', 'Objective-C'],
  ['perl', 'Perl'],
  ['php', 'PHP'],
  ['python', 'Python'],
  ['r', 'R'],
  ['ruby', 'Ruby'],
  ['rust', 'Rust'],
  ['scss', 'SCSS'],
  ['shell', 'Shell'],
  ['sql', 'SQL'],
  ['swift', 'Swift'],
  ['typescript', 'TypeScript'],
  ['vbnet', 'VB.NET'],
  ['yaml', 'YAML'],
];

const ALIASES: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  sh: 'bash',
  zsh: 'bash',
  py: 'python',
  rb: 'ruby',
  rs: 'rust',
  yml: 'yaml',
  html: 'xml',
  toml: 'ini',
  'c#': 'csharp',
  'c++': 'cpp',
  text: 'plaintext',
  txt: 'plaintext',
};

export function languageLabel(lang: string | null | undefined): string {
  const id = ALIASES[lang ?? ''] ?? lang ?? 'plaintext';
  return CODE_LANGUAGES.find(([l]) => l === id)?.[1] ?? id;
}

function LanguagePicker({
  value,
  onChange,
  editable,
}: {
  value: string;
  onChange: (lang: string) => void;
  editable: boolean;
}) {
  const t = useTranslations('contentBlocks');
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const list = useMemo(
    () =>
      CODE_LANGUAGES.filter(([id, label]) =>
        `${id} ${label}`.toLowerCase().includes(q.trim().toLowerCase()),
      ),
    [q],
  );
  const label = languageLabel(value);
  if (!editable) return <span className="px-1.5 text-[12px] text-fg-muted">{label}</span>;
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQ('');
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex h-6 items-center gap-0.5 rounded px-1.5 text-[12px] text-fg-muted hover:bg-hover"
          data-testid="code-language"
        >
          {label}
          <ChevronDown className="size-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[220px] p-1"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <input
          autoFocus={autoFocusSearch()}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && list[0]) {
              e.preventDefault();
              onChange(list[0][0]);
              setOpen(false);
            }
          }}
          placeholder={t('codeLanguageSearch')}
          className="mb-1 h-7 w-full rounded border border-border bg-bg px-2 text-[13px] outline-none focus:border-accent"
          data-testid="code-language-search"
        />
        <div className="max-h-[260px] overflow-y-auto">
          {list.map(([id, l]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                onChange(id);
                setOpen(false);
              }}
              className={cn(
                'flex h-7 w-full items-center justify-between rounded px-2 text-left text-[13px] hover:bg-hover',
                id === (ALIASES[value] ?? value) && 'font-medium',
              )}
              data-testid="code-language-option"
            >
              {l}
              {id === (ALIASES[value] ?? value) && <Check className="size-3.5" />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Mermaid-Diagramm, Bibliothek erst bei Bedarf geladen. */
function MermaidPreview({ source }: { source: string }) {
  const t = useTranslations('contentBlocks');
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!source.trim()) {
      setSvg(null);
      setError(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const mermaid = (await import('mermaid')).default;
        const dark = document.documentElement.classList.contains('dark');
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: dark ? 'dark' : 'neutral',
          fontFamily: 'inherit',
        });
        const out = await mermaid.render(`jt-mermaid-${id}`, source);
        if (!cancelled) {
          setSvg(out.svg);
          setError(null);
        }
      } catch (err) {
        document.getElementById(`djt-mermaid-${id}`)?.remove();
        if (!cancelled) setError((err as Error).message?.split('\n')[0] ?? 'Fehler');
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [source, id]);
  if (error)
    return (
      <div className="px-3 pb-2 text-[12px] text-[var(--c-red)]" data-testid="mermaid-error">
        {t('mermaidError')}: {error}
      </div>
    );
  if (!svg) return null;
  return (
    <div
      className="flex justify-center overflow-x-auto px-3 pb-3 [&_svg]:max-w-full"
      data-testid="mermaid-preview"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

function CodeBlockView({ node, updateAttributes, editor }: NodeViewProps) {
  const t = useTranslations('contentBlocks');
  const lang = String(node.attrs.language ?? 'plaintext');
  const [copied, setCopied] = useState(false);
  const isMermaid = (ALIASES[lang] ?? lang) === 'mermaid';
  return (
    <NodeViewWrapper className="jt-code-block group/code relative" data-type="codeBlock">
      <div
        contentEditable={false}
        className="jt-code-tools absolute left-2 right-2 top-1 z-[1] flex items-center justify-between opacity-0 transition-opacity group-hover/code:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100"
      >
        <LanguagePicker
          value={lang}
          editable={editor.isEditable}
          onChange={(language) => updateAttributes({ language })}
        />
        <button
          type="button"
          className="flex h-6 items-center gap-1 rounded px-1.5 text-[12px] text-fg-muted hover:bg-hover"
          onClick={() => {
            void navigator.clipboard?.writeText(node.textContent).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
          data-testid="code-copy"
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? t('codeCopied') : t('codeCopy')}
        </button>
      </div>
      <pre className={cn(isMermaid && 'mb-0')}>
        <NodeViewContent<'code'> as="code" className={`language-${lang}`} />
      </pre>
      {isMermaid && <MermaidPreview source={node.textContent} />}
    </NodeViewWrapper>
  );
}

export const CodeBlockWithView = CodeBlockLowlight.extend({
  addNodeView: () => ReactNodeViewRenderer(CodeBlockView),
}).configure({ lowlight, defaultLanguage: 'plaintext', enableTabIndentation: true, tabSize: 2 });

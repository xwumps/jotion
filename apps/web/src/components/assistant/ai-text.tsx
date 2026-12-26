'use client';

import { markdownToPm } from '@jotion/editor/markdown';
import katex from 'katex';
import Link from 'next/link';
import { Fragment, memo, useDeferredValue, useMemo, type ReactNode } from 'react';

type Node = ReturnType<typeof markdownToPm>['content'][number];
const MAX_LATEX = 5000;

/**
 * Antwort der KI als formatierter Text. Baut nur React-Elemente aus dem Markdown, nie HTML aus der
 * Antwort. Bilder fallen weg: Ihr Abruf könnte Inhalte aus Seiten an fremde Adressen verraten.
 */
export const AiText = memo(function AiText({ text, testId }: { text: string; testId?: string }) {
  // Beim Streamen darf das Setzen hinterherhinken, die Oberfläche bleibt flüssig
  const deferred = useDeferredValue(text);
  const nodes = useMemo(
    () => markdownToPm(deferred, { resolveImage: () => null }).content,
    [deferred],
  );
  return (
    <div className="jt-editor jt-ai-text" data-testid={testId}>
      {renderAll(nodes)}
    </div>
  );
});

const renderAll = (nodes: Node[] | undefined): ReactNode =>
  nodes?.map((n, i) => <Fragment key={i}>{render(n)}</Fragment>);

function Tex({ latex, block }: { latex: string; block?: boolean }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex.slice(0, MAX_LATEX), {
        displayMode: !!block,
        trust: false,
        strict: 'ignore',
        maxSize: 50,
        maxExpand: 500,
      });
    } catch {
      return null;
    }
  }, [latex, block]);
  if (html === null) return <code>{latex}</code>;
  const Tag = block ? 'div' : 'span';
  // Nur was KaTeX selbst erzeugt (trust: false, ohne eigenes HTML und ohne Links)
  return (
    <Tag
      className={block ? 'jt-math-block overflow-x-auto' : 'jt-math-inline'}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function AiLink({ href, children }: { href: string; children: ReactNode }) {
  let url: URL | null = null;
  try {
    url = new URL(href, window.location.origin);
  } catch {
    /* kein Ziel: nur Text */
  }
  if (!url || !/^(https?|mailto):$/.test(url.protocol)) return <>{children}</>;
  if (url.origin === window.location.origin) {
    // Nur Seiten, keine Adressen, die beim Öffnen etwas auslösen
    if (!/^\/w\/[\w-]+\/p\/[\w-]+$/.test(url.pathname)) return <>{children}</>;
    return (
      <Link href={url.pathname + url.hash} prefetch={false}>
        {children}
      </Link>
    );
  }
  return (
    <a href={url.href} target="_blank" rel="noopener noreferrer nofollow" title={url.href}>
      {children}
      {/* Wohin es wirklich geht, auch wenn der Text etwas anderes sagt */}
      {url.host && <span className="text-fg-subtle"> ({url.host})</span>}
    </a>
  );
}

function render(n: Node): ReactNode {
  const attrs = n.attrs ?? {};
  const inner = () => renderAll(n.content);
  switch (n.type) {
    case 'text': {
      let out: ReactNode = n.text;
      for (const m of n.marks ?? []) {
        if (m.type === 'code') out = <code>{out}</code>;
        else if (m.type === 'bold') out = <strong>{out}</strong>;
        else if (m.type === 'italic') out = <em>{out}</em>;
        else if (m.type === 'strike') out = <s>{out}</s>;
        else if (m.type === 'link') out = <AiLink href={String(m.attrs?.href)}>{out}</AiLink>;
      }
      return out;
    }
    case 'paragraph':
      return <p>{inner()}</p>;
    case 'heading': {
      const Tag = `h${Math.min(3, Number(attrs.level) || 1)}` as 'h1' | 'h2' | 'h3';
      return <Tag>{inner()}</Tag>;
    }
    case 'bulletList':
      return <ul>{inner()}</ul>;
    case 'orderedList':
      return <ol start={Number(attrs.start) || 1}>{inner()}</ol>;
    case 'listItem':
      return <li>{inner()}</li>;
    case 'taskList':
      return <ul data-type="taskList">{inner()}</ul>;
    case 'taskItem':
      return (
        <li data-checked={!!attrs.checked}>
          <label>
            <input type="checkbox" checked={!!attrs.checked} disabled readOnly />
          </label>
          <div>{inner()}</div>
        </li>
      );
    case 'blockquote':
      return <blockquote>{inner()}</blockquote>;
    case 'callout':
      return (
        <div className="my-1 flex gap-2 rounded-lg bg-bg-sidebar p-3">
          <span aria-hidden>{String(attrs.icon ?? '')}</span>
          <div className="min-w-0 flex-1">{inner()}</div>
        </div>
      );
    case 'codeBlock':
      return (
        <pre>
          <code>{inner()}</code>
        </pre>
      );
    case 'details':
      return <details className="my-1">{inner()}</details>;
    case 'detailsSummary':
      return <summary className="cursor-pointer font-medium">{inner()}</summary>;
    case 'table':
      return (
        <div className="my-2 overflow-x-auto">
          <table>
            <tbody>{inner()}</tbody>
          </table>
        </div>
      );
    case 'tableRow':
      return <tr>{inner()}</tr>;
    case 'tableHeader':
      return <th>{inner()}</th>;
    case 'tableCell':
      return <td>{inner()}</td>;
    case 'horizontalRule':
      return <hr />;
    case 'hardBreak':
      return <br />;
    case 'mathInline':
      return <Tex latex={String(attrs.latex ?? '')} />;
    case 'mathBlock':
      return <Tex latex={String(attrs.latex ?? '')} block />;
    default:
      return inner();
  }
}

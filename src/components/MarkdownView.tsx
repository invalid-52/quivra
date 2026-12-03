import React, { useMemo } from 'react';
import { renderSafeMarkdown } from '../utils/markdown';
import { useWorkspace } from '../app/WorkspaceContext';

interface MarkdownViewProps {
  content: string;
  className?: string;
}

export function MarkdownView({ content, className = '' }: MarkdownViewProps) {
  const { items, selectItem, createItem, pushToast } = useWorkspace();

  const html = useMemo(() => renderSafeMarkdown(content), [content]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const wikiBtn = target.closest('[data-wikilink]') as HTMLElement | null;
    if (!wikiBtn) return;

    const targetTitle = wikiBtn.getAttribute('data-wikilink')?.trim();
    if (!targetTitle) return;

    const match = items.find(
      (i) => i.status !== 'trashed' && i.title.toLowerCase() === targetTitle.toLowerCase(),
    );
    if (match) {
      selectItem(match.id, { openInStudio: true });
    } else {
      void createItem({
        type: 'note',
        title: targetTitle,
        content: `# ${targetTitle}\n\nCreated from wikilink reference.`,
        status: 'active',
      }).then((created) => {
        selectItem(created.id, { openInStudio: true });
        pushToast({ tone: 'info', message: `Created linked note "${targetTitle}".` });
      });
    }
  };

  return (
    <div
      className={`quivra-prose ${className}`}
      onClick={handleClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

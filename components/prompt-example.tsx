'use client';

import Link from 'next/link';
import { track } from '@/lib/analytics';
import { useState } from 'react';

export function PromptExample({ label, prompt, href }: { label: string; prompt: string; href: string }) {
  const [copied, setCopied] = useState(false);

  async function copyPrompt() {
    await navigator.clipboard.writeText(prompt);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return <div className="prompt-example">
    <div className="prompt-example-heading"><span>{label}</span><button type="button" onClick={copyPrompt}>{copied ? 'Copied' : 'Copy prompt'}</button></div>
    <pre><code>{prompt}</code></pre>
    <Link className="inline-action" href={href} onClick={event => {
      const samples = Array.from(document.querySelectorAll('#proven .prompt-example a'));
      const index = samples.indexOf(event.currentTarget);
      if (index >= 0 && index < 8) track('prompt_try', { example: 'prompt-guide-' + (index + 1) });
    }}>Try in studio</Link>
  </div>;
}

export function BrowsePrompts() {
  return <a className="inline-action" href="#proven" onClick={event => {
    const group = document.querySelector<HTMLDetailsElement>('#proven');
    if (!group || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    group.open = true;
    const first = group.querySelector<HTMLElement>('.prompt-example');
    first?.querySelector('button')?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: 'center' });
  }}>Browse proven prompts</a>;
}

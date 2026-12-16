/** PrintableMenu sends only the selected promotional copy in the URL fragment. */
export function readMenuPoster(fragment: string): string | null {
  if (!fragment.startsWith('#studio?')) return null;
  const prompt = new URLSearchParams(fragment.slice('#studio?'.length)).get('poster');
  return prompt && prompt.trim().length >= 3 && prompt.length <= 4000 ? prompt : null;
}

export function menuPosterReturn(fragment: string): string {
  const url = new URL('https://printablemenu.com/');
  if (fragment.startsWith('#studio?')) {
    const params = new URLSearchParams(fragment.slice('#studio?'.length));
    try {
      const target = new URL(params.get('return') || '/', url);
      if (target.origin === url.origin && ['/', '/es/'].includes(target.pathname)) {
        url.pathname = target.pathname;
        const template = target.searchParams.get('template');
        if (template && /^[a-z-]{1,50}$/.test(template)) url.searchParams.set('template', template);
      }
    } catch { /* Fall back to the menu editor. */ }
  }
  url.hash = 'menu-editor';
  return url.href;
}

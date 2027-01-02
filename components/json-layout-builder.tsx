'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Check, Copy, Move, Plus, Upload } from 'lucide-react';
import { validateLayout } from '@/lib/generation';
import {
  checkLayout,
  initialPoster,
  layoutJSON,
  layoutWarnings,
  origins,
  edition,
  type Field,
  type Origin,
  type Box,
  type Draft,
} from '@/lib/series';
import { track } from '@/lib/analytics';
import { Studio } from './studio';

type TemplateName = 'jazz' | 'menu' | 'poster' | 'label';
type LayoutName = TemplateName | 'imported';
type Template = {
  name: string;
  description: string;
  summary: string;
  fields: Field[];
  extra?: Record<string, unknown>;
};

const templates: Record<TemplateName, Template> = {
  jazz: {
    name: 'Gig poster',
    description: 'Headline, illustration, date and time.',
    summary: '',
    fields: initialPoster.fields,
  },
  menu: {
    name: 'Menu Card',
    description: 'Seven regions for a bilingual heading, two items, prices, and a footer.',
    summary:
      'A cream paper café menu card photographed from above on a wooden table, warm natural light, refined editorial food photography.',
    fields: [
      {
        key: 'title',
        label: 'text',
        name: 'Title',
        caption: 'Large Chinese title centered at the top',
        value: '今日特调',
        bbox: [-380, -420, -240, 420],
      },
      {
        key: 'subtitle',
        label: 'text',
        name: 'Subtitle',
        caption: 'Small English subtitle below the title',
        value: "TODAY'S SPECIAL",
        bbox: [-220, -400, -140, 400],
      },
      {
        key: 'item1',
        label: 'text',
        name: 'Item 1',
        caption: 'First menu item aligned left',
        value: '桂花拿铁 Osmanthus Latte',
        bbox: [-100, -420, -40, 200],
      },
      {
        key: 'price1',
        label: 'text',
        name: 'Price 1',
        caption: 'First price aligned right',
        value: '$6.50',
        bbox: [-100, 220, -40, 400],
      },
      {
        key: 'item2',
        label: 'text',
        name: 'Item 2',
        caption: 'Second menu item aligned left',
        value: '抹茶芝士蛋糕 Matcha Cheesecake',
        bbox: [0, -420, 60, 200],
      },
      {
        key: 'price2',
        label: 'text',
        name: 'Price 2',
        caption: 'Second price aligned right',
        value: '$8.00',
        bbox: [0, 220, 60, 400],
      },
      {
        key: 'footer',
        label: 'text',
        name: 'Footer',
        caption: 'Small availability note near the bottom',
        value: '每日限量 · while supplies last',
        bbox: [120, -400, 180, 400],
      },
    ],
  },
  poster: {
    name: 'Text poster',
    description: 'Four wide regions for a headline, subtitle, event details, and CTA.',
    summary:
      'A bold vertical event poster with high contrast typography, a restrained color palette, and clear visual hierarchy.',
    fields: [
      {
        key: 'headline',
        label: 'text',
        name: 'Headline',
        caption: 'Large bold headline across the top',
        value: 'WEEKEND MARKET',
        bbox: [-450, -450, -350, 450],
      },
      {
        key: 'subtitle',
        label: 'text',
        name: 'Subtitle',
        caption: 'Supporting subtitle below the headline',
        value: 'Local makers · food · music',
        bbox: [-300, -350, -220, 350],
      },
      {
        key: 'info',
        label: 'text',
        name: 'Date / Place',
        caption: 'Event date and location in the upper middle',
        value: 'SAT 10:00–18:00 · RIVERSIDE PARK',
        bbox: [-180, -300, -120, 300],
      },
      {
        key: 'cta',
        label: 'text',
        name: 'CTA',
        caption: 'Short call to action near the bottom',
        value: 'FREE ENTRY',
        bbox: [340, -200, 400, 200],
      },
    ],
  },
  label: {
    name: 'Product Label',
    description: 'Five regions for a brand, product name, split description, and footer.',
    summary:
      'A premium product label on warm textured paper, elegant restrained typography, photographed with soft studio light.',
    fields: [
      {
        key: 'brand',
        label: 'text',
        name: 'Brand',
        caption: 'Elegant brand name at the top',
        value: 'BOTANICA',
        bbox: [-420, -300, -340, 300],
      },
      {
        key: 'product',
        label: 'text',
        name: 'Product',
        caption: 'Product name centered below the brand',
        value: 'WILDFLOWER HONEY',
        bbox: [-300, -300, -220, 300],
      },
      {
        key: 'descL',
        label: 'text',
        name: 'Description left',
        caption: 'Short feature statement on the left',
        value: 'Raw & Unfiltered',
        bbox: [-180, -400, -80, 0],
      },
      {
        key: 'descR',
        label: 'text',
        name: 'Description right',
        caption: 'Short origin statement on the right',
        value: 'Small Batch',
        bbox: [-180, 0, -80, 400],
      },
      {
        key: 'footer',
        label: 'text',
        name: 'Footer',
        caption: 'Net weight centered near the bottom',
        value: 'Net Wt. 12 oz (340 g)',
        bbox: [300, -300, 360, 300],
      },
    ],
  },
};

const emptyImported: Template = {
  name: 'Imported layout',
  description: 'A layout loaded from JSON.',
  summary: 'Describe the complete image.',
  fields: [],
};
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(value)));

export function JsonLayoutBuilder() {
  const [selected, setSelected] = useState<LayoutName>('jazz');
  const [layouts, setLayouts] = useState<Record<LayoutName, Template>>(() => ({
    ...structuredClone(templates),
    imported: emptyImported,
  }));
  const [style, setStyle] = useState(initialPoster.style);
  const [palette, setPalette] = useState(initialPoster.palette);
  const [previous, setPrevious] = useState<Draft['previous']>();
  const [origin, setOrigin] = useState<Origin>('editor');
  const [active, setActive] = useState(0);
  const [showExample, setShowExample] = useState(false);
  const [copied, setCopied] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const [locked, setLocked] = useState(false);
  const seen = useRef(new Set<string>());
  const demo = useRef<HTMLDivElement>(null);
  const template = layouts[selected];
  const { fields } = template;
  const poster = selected === 'jazz' ? { fields, style, palette } : undefined;
  const output = layoutJSON(fields, template.summary, poster, template.extra);
  const invalid = checkLayout(output, fields, poster);
  const warnings = layoutWarnings(fields);
  const tags = {
    origin,
    edition: poster ? edition(poster, previous) : 'sample',
    example: 'night-jazz-v1',
  } as const;

  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const legacy = query.get('template');
    if (legacy === 'menu' || legacy === 'poster' || legacy === 'label') setSelected(legacy);
    const from = origins.find((o) => query.get('from') === o);
    if (query.get('preset') === 'night-jazz' && from) setOrigin(from);
  }, []);

  useEffect(() => {
    if (selected !== 'jazz' || !demo.current || seen.current.has('view') || !('IntersectionObserver' in window))
      return;
    let timer: number | undefined;
    let visible = false;
    function start() {
      clearTimeout(timer);
      if (visible && !document.hidden && !seen.current.has('view'))
        timer = window.setTimeout(() => {
          seen.current.add('view');
          track('layout_view', { origin, example: 'night-jazz-v1' });
        }, 1000);
    }
    const observer = new IntersectionObserver(
      ([row]) => {
        visible = row.intersectionRatio >= 0.5;
        start();
      },
      { threshold: 0.5 },
    );
    observer.observe(demo.current);
    document.addEventListener('visibilitychange', start);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener('visibilitychange', start);
    };
  }, [selected, origin]);

  function changeTemplate(key: LayoutName) {
    setSelected(key);
    setActive(0);
    setImportError('');
    setShowExample(false);
  }
  function reset() {
    setLayouts({ ...structuredClone(templates), imported: emptyImported });
    setStyle(initialPoster.style);
    setPalette(initialPoster.palette);
    setPrevious(undefined);
    changeTemplate('jazz');
    setImportText('');
    setCopied(false);
  }
  function restore(saved: Draft) {
    setOrigin(saved.origin);
    setLayouts((current) => ({ ...current, jazz: { ...templates.jazz, fields: saved.poster.fields } }));
    setStyle(saved.poster.style);
    setPalette(saved.poster.palette);
    setPrevious(saved.previous);
    changeTemplate('jazz');
  }
  function edit() {
    setShowExample(false);
    document.getElementById('region-0')?.focus({ preventScroll: true });
    document.getElementById('layout-fields')?.scrollIntoView({ block: 'center' });
  }
  function updateTemplate(updater: (current: Template) => Template) {
    setLayouts((current) => ({ ...current, [selected]: updater(current[selected]) }));
  }

  function updateField(index: number, changes: Partial<Field>) {
    if (poster && changes.value !== undefined && index < 2 && !seen.current.has('edit')) {
      const next = { ...poster, fields: fields.map((f, i) => (i === index ? { ...f, ...changes } : f)) };
      if (edition(next, previous) === (previous ? 'next' : 'custom')) {
        seen.current.add('edit');
        track('layout_edit', { ...tags, edition: edition(next, previous) });
      }
    }
    if (poster && changes.bbox && !seen.current.has('move')) {
      seen.current.add('move');
      track('layout_move', tags);
    }
    if (changes.bbox && !poster && selected !== 'imported') changes.caption = fields[index].name;
    updateTemplate((current) => ({
      ...current,
      fields: current.fields.map((field, fieldIndex) => (fieldIndex === index ? { ...field, ...changes } : field)),
    }));
  }

  function updateBox(index: number, bbox: Box) {
    updateField(index, { bbox });
  }

  function startPointer(event: ReactPointerEvent<HTMLElement>, index: number, action: 'move' | 'resize') {
    if (locked) return;
    setActive(index);
    event.preventDefault();
    event.stopPropagation();
    const canvas = event.currentTarget.closest('.layout-canvas') as HTMLElement | null;
    if (!canvas) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const start = [...template.fields[index].bbox] as Box;
    event.currentTarget.setPointerCapture(event.pointerId);
    const move = (next: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const dx = ((next.clientX - startX) / rect.width) * 1024;
      const dy = ((next.clientY - startY) / rect.height) * 1024;
      if (action === 'move') {
        const height = start[2] - start[0];
        const width = start[3] - start[1];
        const top = clamp(start[0] + dy, -512, 512 - height);
        const left = clamp(start[1] + dx, -512, 512 - width);
        updateBox(index, [top, left, top + height, left + width]);
      } else {
        updateBox(index, [
          start[0],
          start[1],
          clamp(start[2] + dy, start[0] + 32, 512),
          clamp(start[3] + dx, start[1] + 32, 512),
        ]);
      }
    };
    const up = () => {
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointercancel', up, { once: true });
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
  }

  function addRegion(label: Field['label']) {
    const count = template.fields.length + 1;
    setActive(count - 1);
    requestAnimationFrame(() => document.getElementById('region-' + (count - 1))?.focus());
    updateTemplate((current) => ({
      ...current,
      fields: [
        ...current.fields,
        {
          key: `region-${Date.now()}`,
          label,
          name: `${label === 'text' ? 'Text' : 'Illustration'} ${count}`,
          caption: 'Custom region',
          value: '',
          bbox: [-80, -220, 20, 220],
        },
      ],
    }));
  }

  function importLayout() {
    setImportError('');
    try {
      const parsed = validateLayout(importText.trim(), 'square');
      const { caption, ...extra } = parsed.summary;
      const imported: Template = {
        name: 'Imported layout',
        description: `${parsed.items.length} regions loaded from JSON.`,
        summary: caption,
        extra,
        fields: parsed.items.map((item, index) => ({
          key: `imported-${index}`,
          label: item.label,
          name: item.label === 'text' ? `Text ${index + 1}` : `Object ${index + 1}`,
          caption: item.caption,
          value: item.label === 'text' ? item.text || '' : item.caption,
          bbox: [...item.bbox] as Box,
        })),
      };
      setLayouts((current) => ({ ...current, imported }));
      changeTemplate('imported');
    } catch (error) {
      setImportError((error as Error).message);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(output);
    } catch {
      const box = document.getElementById('layout-code');
      box?.closest('details')?.setAttribute('open', '');
      box?.focus();
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="series-editor" id="editor">
      <fieldset className="builder-card layout-builder" disabled={locked}>
        <div className="series-nav" role="group" aria-label="Layout template">
          {(Object.keys(templates) as TemplateName[]).map((key) => (
            <button key={key} aria-pressed={selected === key} onClick={() => changeTemplate(key)}>
              {templates[key].name}
            </button>
          ))}
          <button aria-expanded={selected === 'imported' || undefined} onClick={() => changeTemplate('imported')}>
            <Upload size={14} /> Import JSON
          </button>
        </div>
        {selected === 'imported' && (
          <div className="layout-import">
            <textarea
              aria-label="JSON layout to import"
              value={importText}
              onChange={(event) => setImportText(event.target.value)}
              placeholder="Paste a square MOSS-Image layout here"
            />
            <button type="button" onClick={importLayout}>
              Load JSON
            </button>
            {importError && <p role="alert">{importError}</p>}
            <p>
              Review directions and objects in your own captions after changing a region. Imported descriptions
              stay as written.
            </p>
          </div>
        )}
        <div className="series-grid">
          <div className="series-pair" data-example={showExample}>
            {poster && (
              <div className="series-switch">
                <button aria-pressed={!showExample} onClick={() => setShowExample(false)}>
                  Your layout
                </button>
                <button aria-pressed={showExample} onClick={() => setShowExample(true)}>
                  Original example
                </button>
              </div>
            )}
            <div className="series-draft">
              <strong>Layout draft</strong>
              <div className="layout-canvas" ref={demo} aria-label="1024 by 1024 visual layout canvas">
                {fields.map((field, index) => {
                  const [t, l, b, r] = field.bbox;
                  return (
                    <div
                      className={`layout-region ${field.label} ${index === active ? 'selected' : ''}`}
                      key={field.key}
                      role="button"
                      tabIndex={locked ? -1 : 0}
                      aria-label={`Move ${field.name}`}
                      aria-pressed={index === active}
                      style={{
                        top: `${(t + 512) / 10.24}%`,
                        left: `${(l + 512) / 10.24}%`,
                        width: `${Math.max(0, r - l) / 10.24}%`,
                        height: `${Math.max(0, b - t) / 10.24}%`,
                      }}
                      onPointerDown={(event) => startPointer(event, index, 'move')}
                      onFocus={() => setActive(index)}
                      onKeyDown={(event) => {
                        if (locked) return;
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          document.getElementById('region-' + index)?.focus();
                          return;
                        }
                        if (!event.key.startsWith('Arrow')) return;
                        event.preventDefault();
                        const dx = clamp(
                          event.key === 'ArrowLeft' ? -4 : event.key === 'ArrowRight' ? 4 : 0,
                          -512 - l,
                          512 - r,
                        );
                        const dy = clamp(
                          event.key === 'ArrowUp' ? -4 : event.key === 'ArrowDown' ? 4 : 0,
                          -512 - t,
                          512 - b,
                        );
                        updateBox(index, [t + dy, l + dx, b + dy, r + dx]);
                      }}
                    >
                      <span>
                        <Move size={12} />
                        {field.value || field.name}
                      </span>
                      <i
                        aria-label={`Resize ${field.name}`}
                        onPointerDown={(event) => startPointer(event, index, 'resize')}
                      />
                    </div>
                  );
                })}
              </div>
              <small>Drag to move. Resize from the corner or use the coordinates below.</small>
            </div>
            {poster && (
              <div className="series-original">
                <strong>Original example · SFT</strong>
                <Image
                  src="/images/night-jazz.webp"
                  alt="NIGHT JAZZ poster with a red trumpet on navy, MAY 18 at 19:30"
                  width={1024}
                  height={1024}
                  priority
                />
                <small>
                  Seed 91452 · 50 steps · CFG 3 · Expansion off. This original stays fixed as you edit.
                </small>
              </div>
            )}
          </div>
          <div className="layout-fields" id="layout-fields">
            <h2>{poster ? (previous ? 'Your next show' : 'Make it yours') : template.name}</h2>
            {previous && poster && (
              <div className="series-note">
                Positions and colors carried over. Review the date and time.{' '}
                {tags.edition === 'revision' ? 'The headline and illustration are unchanged. ' : ''}
                <button
                  onClick={() => {
                    const values = ['VINYL NIGHT', 'One red vinyl record', 'MAY 25', '20:00'];
                    updateTemplate((current) => ({
                      ...current,
                      fields: current.fields.map((f, i) => (i < 4 ? { ...f, value: values[i] } : f)),
                    }));
                  }}
                >
                  Try a vinyl night example
                </button>
              </div>
            )}
            {!poster && (
              <label>
                Scene summary
                <input
                  value={template.summary}
                  onChange={(event) => updateTemplate((current) => ({ ...current, summary: event.target.value }))}
                />
              </label>
            )}
            {fields.map((field, index) => (
              <div key={field.key} className={active === index ? 'series-input active' : 'series-input'}>
                <label>
                  {field.name}
                  <input
                    id={'region-' + index}
                    onFocus={() => {
                      setActive(index);
                      setShowExample(false);
                    }}
                    value={field.value}
                    onChange={(event) => updateField(index, { value: event.target.value })}
                  />
                </label>
                {(!poster || index >= 4) && (
                  <button
                    aria-label={'Remove ' + field.name}
                    onClick={() => {
                      updateTemplate((current) => ({ ...current, fields: fields.filter((_, i) => index !== i) }));
                      setActive(0);
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            <div className="layout-fields-title">
              <button disabled={fields.length >= 50} onClick={() => addRegion('text')}>
                <Plus size={14} /> Add text
              </button>
              <button disabled={fields.length >= 50} onClick={() => addRegion('object')}>
                <Plus size={14} /> Add illustration
              </button>
            </div>
            {poster && (
              <details>
                <summary>Art direction</summary>
                <label>
                  Print style
                  <input value={style} onChange={(e) => setStyle(e.target.value)} />
                </label>
                <label>
                  Palette
                  <input value={palette} onChange={(e) => setPalette(e.target.value)} />
                </label>
              </details>
            )}
            {fields[active] && (
              <details>
                <summary>Coordinates · {fields[active].name}</summary>
                <div className="bbox-inputs">
                  {fields[active].bbox.map((value, i) => (
                    <label key={i}>
                      {['T', 'L', 'B', 'R'][i]}
                      <input
                        aria-label={fields[active].name + ' ' + ['top', 'left', 'bottom', 'right'][i]}
                        type="number"
                        min="-512"
                        max="512"
                        value={value}
                        onChange={(event) => {
                          const box = [...fields[active].bbox] as Box;
                          box[i] = Number(event.target.value);
                          updateBox(active, box);
                        }}
                      />
                    </label>
                  ))}
                </div>
              </details>
            )}
          </div>
        </div>
        {warnings.length > 0 && (
          <ul className="series-note">
            {warnings.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
        {invalid && (
          <p role="alert" className="error">
            {invalid}
          </p>
        )}
        <div className="series-export">
          <details>
            <summary>JSON preview · {output.length} / 4,000</summary>
            <textarea
              id="layout-code"
              aria-label="Generated JSON"
              readOnly
              onFocus={(e) => e.target.select()}
              value={output}
            />
          </details>
          <a href="#studio" className="series-review">
            Review &amp; render ↓
          </a>
          <button disabled={!!invalid} onClick={copy}>
            {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Copied' : 'Copy JSON'}
          </button>
        </div>
      </fieldset>
      <Studio
        editor={{
          output,
          poster,
          previous,
          origin,
          invalid,
          reset,
          restore,
          edit,
          setLocked,
          next: (snapshot, values) => {
            setPrevious(values);
            setLayouts((current) => ({
              ...current,
              jazz: { ...templates.jazz, fields: structuredClone(snapshot.fields) },
            }));
            setStyle(snapshot.style);
            setPalette(snapshot.palette);
            changeTemplate('jazz');
            requestAnimationFrame(edit);
          },
        }}
      />
      <p className="builder-reference">
        Prefer a plain prompt? <Link href="/#studio">Use the text studio</Link> or read the{' '}
        <Link href="/guide/json-layout/">JSON Layout reference</Link>.
      </p>
    </div>
  );
}

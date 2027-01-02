export const seriesEvents = [
  'layout_view',
  'layout_edit',
  'layout_move',
  'layout_render',
  'layout_login',
  'layout_return',
  'layout_cancel',
  'layout_invalid',
  'layout_next',
  'layout_reloaded',
  'open_image',
] as const;
export const origins = ['home', 'preset', 'prompt', 'guide', 'editor'] as const;
export type Origin = (typeof origins)[number];
export const versions = ['sample', 'custom', 'revision', 'next', 'recovery'] as const;
export type Version = (typeof versions)[number];
export type SeriesTags = { origin: Origin; edition: Version; example: 'night-jazz-v1' };

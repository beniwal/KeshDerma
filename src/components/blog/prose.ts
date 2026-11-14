/**
 * Article body classes shared by the public post page and the admin editor, so the editor shows
 * the article as it will look. The base `.kd-prose` and `.kd-callout` styles live in globals.css;
 * these add the callout tones and spacing.
 */
export const articleProse =
  'kd-prose [&>*:first-child]:mt-0 ' +
  '[&_.kd-callout]:my-8 [&_.kd-callout>p:first-child]:mt-0 [&_.kd-callout>*+*]:mt-3 ' +
  '[&_.kd-callout[data-tone=tip]]:border-green-200 [&_.kd-callout[data-tone=tip]]:bg-green-50 ' +
  '[&_.kd-callout[data-tone=note]]:border-line [&_.kd-callout[data-tone=note]]:bg-cream ' +
  '[&_.kd-callout[data-tone=caution]]:border-l-4 [&_.kd-callout[data-tone=caution]]:border-l-gold-500'

export const SITE = {
  name: 'SPATIAL MATH',
  description: 'Hands-on geometry for kids and grown-ups. Drag the shapes and watch the rules hold.',
  source: 'https://github.com/HulkBuilder/math',
};

/** Link to a page on this site. GitHub Pages serves it from a subfolder, so never write "/monge/" by hand. */
export const link = (path = ''): string => `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${path}`;

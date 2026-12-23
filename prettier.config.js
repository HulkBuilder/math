/** One format for everyone, so changes only show what someone meant to change. Run: npm run format */
export default {
  printWidth: 130,
  singleQuote: true,
  plugins: ['prettier-plugin-astro'],
  overrides: [{ files: '*.astro', options: { parser: 'astro' } }],
};

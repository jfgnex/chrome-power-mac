const path = require('path');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    path.join(__dirname, 'packages/renderer/index.html'),
    path.join(__dirname, 'packages/renderer/src/**/*.{js,ts,jsx,tsx}'),
  ],
  important: true,
  theme: {
    extend: {},
  },
  corePlugins: {
    preflight: false,
  },
  plugins: [],
};

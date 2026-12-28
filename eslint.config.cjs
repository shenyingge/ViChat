'use strict';
const globals = require('globals');
const safety = {
  'no-constant-binary-expression': 'error',
  'no-dupe-args': 'error',
  'no-dupe-keys': 'error',
  'no-duplicate-case': 'error',
  'no-unreachable': 'error',
  'no-unsafe-finally': 'error',
  'no-async-promise-executor': 'error',
  'no-func-assign': 'error',
  'valid-typeof': 'error'
};
module.exports = [
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'reports/**',
      '.vscode-test*/**',
      'vendor/**',
      'media/vendor/**',
      '**/*.min.js',
      'pdfjs.mjs'
    ]
  },
  {
    files: ['**/*.js', '**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
    rules: { ...safety, 'no-undef': 'error' }
  },
  {
    files: ['media/**/*.js'],
    languageOptions: { sourceType: 'script', globals: globals.browser },
    // The webview shares bindings across script tags.
    rules: { 'no-undef': 'off' }
  }
];

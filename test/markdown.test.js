import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAnchorIndex, extractMarkdownLinks, slugifyHeading } from '../src/markdown.js';

test('slugifyHeading creates stable GitHub-style slugs', () => {
  assert.equal(slugifyHeading('Install & Configure `CLI`'), 'install-configure-cli');
  assert.equal(slugifyHeading('  Release Notes ### '), 'release-notes');
  assert.equal(slugifyHeading('Café Başlangıç'), 'café-başlangıç');
  assert.equal(slugifyHeading('Привет мир'), 'привет-мир');
});

test('buildAnchorIndex tracks duplicate headings and inline HTML anchors', () => {
  const anchors = buildAnchorIndex([
    '# Install Guide',
    '## Install Guide',
    '<a id="custom-anchor"></a>',
    '```',
    '# Ignored Heading',
    '```'
  ].join('\n'));

  assert.equal(anchors.has('install-guide'), true);
  assert.equal(anchors.has('install-guide-1'), true);
  assert.equal(anchors.has('custom-anchor'), true);
  assert.equal(anchors.has('ignored-heading'), false);
});

test('extractMarkdownLinks reads inline, reference, image reference, shortcut reference, and autolinks', () => {
  const links = extractMarkdownLinks([
    '[Local](docs/setup.md#install "title")',
    '[API][api]',
    '[Guide]',
    '![Logo][logo]',
    '![Badge]',
    '[Missing][nope]',
    '[Not a reference]',
    '[api]: api.md#reference',
    '[guide]: guide.md',
    '[logo]: assets/logo.svg',
    '[badge]: https://example.com/badge.svg',
    '<https://example.com/docs>',
    '`[Ignored](nope.md)`'
  ].join('\n'), 'README.md');

  assert.equal(links.some((link) => link.kind === 'inline' && link.target === 'docs/setup.md#install'), true);
  assert.equal(links.some((link) => link.kind === 'reference' && link.target === 'api.md#reference'), true);
  assert.equal(links.some((link) => link.kind === 'reference' && link.raw === '[Guide]' && link.target === 'guide.md'), true);
  assert.equal(links.some((link) => link.kind === 'image-reference' && link.raw === '![Logo][logo]' && link.target === 'assets/logo.svg'), true);
  assert.equal(links.some((link) => link.kind === 'image-reference' && link.raw === '![Badge]' && link.target === 'https://example.com/badge.svg'), true);
  assert.equal(links.some((link) => link.kind === 'reference-definition' && link.target === 'api.md#reference'), true);
  assert.equal(links.some((link) => link.kind === 'missing-reference' && link.label === 'nope'), true);
  assert.equal(links.some((link) => link.kind === 'autolink' && link.target === 'https://example.com/docs'), true);
  assert.equal(links.some((link) => link.raw === '[Not a reference]'), false);
  assert.equal(links.some((link) => link.target === 'nope.md'), false);
});

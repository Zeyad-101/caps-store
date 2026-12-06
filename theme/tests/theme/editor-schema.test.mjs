// Editor style guide (docs/design/2026-11-30-owner-editor-design.md, "Rules every setting follows").
// Reads every section {% schema %}, config/settings_schema.json and locales/en.default.schema.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const locale = readJson('locales/en.default.schema.json');

const SCHEMA_RE = /\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema\s*-?%\}/;
const TEXT_TYPES = new Set(['text', 'textarea', 'richtext', 'inline_richtext']);

// Store data, not copy: the store's own phone number and Instagram address are not translated.
const DEFAULT_EXCEPTIONS = new Set(['settings_schema.json › whatsapp_number', 'settings_schema.json › instagram_url']);

const sections = readdirSync(join(root, 'sections'))
  .filter((file) => file.endsWith('.liquid'))
  .map((file) => {
    const match = readFileSync(join(root, 'sections', file), 'utf8').match(SCHEMA_RE);
    return match ? { file, name: file.replace(/\.liquid$/, ''), schema: JSON.parse(match[1]) } : null;
  })
  .filter(Boolean);

// theme_info is metadata, not an editor group.
const themeGroups = readJson('config/settings_schema.json').filter((group) => group.name !== 'theme_info');

/** Every editor-visible string: { where, kind, value, setting }. */
function collectStrings() {
  const out = [];
  const push = (where, kind, value, setting) => {
    if (value !== undefined) out.push({ where, kind, value, setting });
  };
  const walkSettings = (where, settings = []) => {
    for (const setting of settings) {
      const at = `${where} › ${setting.id ?? setting.type}`;
      push(at, 'label', setting.label, setting);
      push(at, 'info', setting.info, setting);
      push(at, 'unit', setting.unit, setting);
      push(at, 'placeholder', setting.placeholder, setting);
      if (setting.type === 'header' || setting.type === 'paragraph') push(at, 'content', setting.content, setting);
      if (TEXT_TYPES.has(setting.type)) push(at, 'default', setting.default, setting);
      for (const option of setting.options ?? []) push(`${at} › ${option.value}`, 'option', option.label, setting);
    }
  };
  for (const group of themeGroups) {
    push(`settings_schema.json › ${group.name}`, 'name', group.name);
    walkSettings('settings_schema.json', group.settings);
  }
  for (const { file, schema } of sections) {
    push(file, 'name', schema.name);
    walkSettings(file, schema.settings);
    const blockTypes = new Map();
    for (const block of schema.blocks ?? []) {
      blockTypes.set(block.type, block);
      push(`${file} › block ${block.type}`, 'name', block.name);
      walkSettings(`${file} › block ${block.type}`, block.settings);
    }
    // Preset copy is what a freshly added section shows, so it is copy too.
    const textIds = (settings = []) =>
      new Set(settings.filter((s) => TEXT_TYPES.has(s.type)).map((s) => s.id));
    const sectionText = textIds(schema.settings);
    for (const preset of schema.presets ?? []) {
      const at = `${file} › preset`;
      push(at, 'name', preset.name);
      for (const [id, value] of Object.entries(preset.settings ?? {})) {
        if (sectionText.has(id)) push(`${at} › ${id}`, 'preset copy', value);
      }
      const presetBlocks = Array.isArray(preset.blocks) ? preset.blocks : Object.values(preset.blocks ?? {});
      for (const block of presetBlocks) {
        const blockText = textIds(blockTypes.get(block.type)?.settings);
        for (const [id, value] of Object.entries(block.settings ?? {})) {
          if (blockText.has(id)) push(`${at} › ${block.type} › ${id}`, 'preset copy', value);
        }
      }
    }
  }
  return out;
}

const strings = collectStrings();

function resolve(key) {
  return key
    .slice(2)
    .split('.')
    .reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), locale);
}

const describe = (item) => `${item.where} (${item.kind}): ${JSON.stringify(item.value)}`;

/** Resolved English labels: setting labels, option labels, headers, section/block/group names. */
function labels() {
  return strings
    .filter((item) => ['label', 'option', 'name'].includes(item.kind) || (item.kind === 'content' && item.setting?.type === 'header'))
    .filter((item) => typeof item.value === 'string' && item.value.startsWith('t:'))
    .map((item) => ({ ...item, text: resolve(item.value) }))
    .filter((item) => typeof item.text === 'string');
}

function allSettings() {
  const out = [];
  for (const group of themeGroups) for (const s of group.settings ?? []) out.push({ where: 'settings_schema.json', setting: s });
  for (const { file, schema } of sections) {
    for (const s of schema.settings ?? []) out.push({ where: file, setting: s });
    for (const block of schema.blocks ?? []) {
      for (const s of block.settings ?? []) out.push({ where: `${file} › block ${block.type}`, setting: s });
    }
  }
  return out;
}

test('every schema string is a translation key', () => {
  const bad = strings.filter((item) => {
    if (item.kind === 'default' && DEFAULT_EXCEPTIONS.has(`${item.where.split(' › ')[0]} › ${item.setting.id}`)) return false;
    if (item.kind === 'default' && item.value === '') return false;
    return typeof item.value !== 'string' || !item.value.startsWith('t:');
  });
  assert.deepEqual(bad.map(describe), []);
});

test('every translation key resolves', () => {
  const bad = strings.filter(
    (item) => typeof item.value === 'string' && item.value.startsWith('t:') && typeof resolve(item.value) !== 'string',
  );
  assert.deepEqual(bad.map(describe), []);
});

test('images and links explain themselves', () => {
  const bad = allSettings()
    .filter(({ setting }) => setting.type === 'image_picker' || setting.type === 'url')
    .filter(({ setting }) => !setting.info)
    .map(({ where, setting }) => `${where} › ${setting.id} (${setting.type})`);
  assert.deepEqual(bad, []);
});

test('blocks are limited', () => {
  const bad = sections
    .filter(({ schema }) => Array.isArray(schema.blocks) && schema.blocks.length > 0)
    .filter(({ schema }) => !Number.isInteger(schema.max_blocks))
    .map(({ file }) => file);
  assert.deepEqual(bad, []);
});

test('group sections can be re-added', () => {
  for (const name of ['header', 'footer', 'floating-whatsapp']) {
    const section = sections.find((s) => s.name === name);
    assert.ok(section, `${name} has a schema`);
    assert.ok(Array.isArray(section.schema.presets) && section.schema.presets.length > 0, `${name} has a preset`);
  }
});

const BANNED = /\b(eyebrow|meta|variant|wordmark|predictive|mega|pills?|ctas?|urls?|handles?|metafields?|px)\b/i;
const CODE_NAMES = /\b(volt|ink|carbon|concrete|fog)\b/i;

test('labels are plain', () => {
  const bad = labels()
    .filter(({ text }) => BANNED.test(text) || CODE_NAMES.test(text.replace(/\([^)]*\)/g, '')))
    .map((item) => `${item.where}: ${item.text}`);
  assert.deepEqual(bad, []);
});

test('labels are short', () => {
  const bad = labels()
    .filter(({ text }) => text.length > 40)
    .map((item) => `${item.where}: ${item.text} (${item.text.length})`);
  assert.deepEqual(bad, []);
});

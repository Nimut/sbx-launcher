import test from 'node:test';
import assert from 'node:assert/strict';
import {readLegacyView} from '../models/view.ts';

const storage = values => ({getItem: key => values[key] ?? null});

test('migrates only valid legacy view values', () => {
    assert.deepEqual(readLegacyView(storage({
        'sbx-launcher.theme': 'dark',
        'sbx-launcher.column-widths': '{"sidebar":255.2,"details":400,"detailsHeight":40}',
    })), {theme:'dark',columns:{sidebar:255,details:400,detailsHeight:280}});
});

test('keeps the legacy theme when column data is corrupt', () => {
    assert.deepEqual(readLegacyView(storage({
        'sbx-launcher.theme': 'light',
        'sbx-launcher.column-widths': '{invalid',
    })), {theme:'light'});
    assert.deepEqual(readLegacyView(storage({})), {});
});

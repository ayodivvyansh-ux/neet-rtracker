import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeQuestionImages } from '../src/services/questionBankService.ts';

test('maps source figure filenames to Supabase assets even when storage filenames differ', () => {
  const question = {
    question_code: 'IMAGE-MAP-001',
    images: [
      {
        local_path: 'images/question_1.png',
        original_url: '/neet/figures/source-figure-1.png'
      },
      {
        local_path: 'images/question_2.png',
        original_url: '/neet/figures/source-figure-2.png'
      }
    ],
    visual_assets: [
      {
        id: 'asset-1',
        storage_bucket: 'neet-source-pdfs',
        storage_path: 'wegentz/run/asset-1.png',
        source_local_path: 'images/question_1.png',
        source_original_url: '/neet/figures/source-figure-1.png',
        is_available: true
      },
      {
        id: 'asset-2',
        storage_bucket: 'neet-source-pdfs',
        storage_path: 'wegentz/run/asset-2.png',
        source_local_path: 'images/question_2.png',
        source_original_url: '/neet/figures/source-figure-2.png',
        is_available: true
      }
    ]
  };

  const merged = mergeQuestionImages(question);

  assert.equal(merged.length, 2, 'matched assets should not be appended a second time');
  assert.equal(merged[0].id, 'asset-1');
  assert.equal(merged[0].storage_path, 'wegentz/run/asset-1.png');
  assert.equal(merged[0].is_available, true);
  assert.equal(merged[1].id, 'asset-2');
  assert.equal(merged[1].storage_path, 'wegentz/run/asset-2.png');
});

test('keeps legacy image entries when no verified storage asset matches', () => {
  const merged = mergeQuestionImages({
    question_code: 'IMAGE-MAP-002',
    images: [{ original_url: '/neet/figures/not-migrated.png' }],
    visual_assets: []
  });

  assert.equal(merged.length, 1);
  assert.equal(merged[0].is_available, false);
  assert.equal(merged[0].source_original_url, '/neet/figures/not-migrated.png');
});

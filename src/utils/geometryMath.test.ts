import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultBlueprintSvg,
  computeBlueprintMetrics,
  computeContourFromAlphaMask,
  convertPointForEngine,
  normalizeBlueprintToGround,
  sanitizeBlueprintFromAI,
} from './geometryMath';
import { cosineSimilarity, rankBySimilarity } from './vectorMath';
import { STARTER_SPECIMENS } from '../data/starterSpecimens';

test('normalizeBlueprintToGround grounds every starter specimen flush at y = 0', () => {
  for (const specimen of STARTER_SPECIMENS) {
    const metrics = computeBlueprintMetrics(specimen, 'godot');
    assert.ok(
      Math.abs(metrics.boundingBox.min[1]) < 0.002,
      `${specimen.id} minY should be ~0, got ${metrics.boundingBox.min[1]}`
    );
    assert.ok(metrics.partCounts.total >= 8, `${specimen.id} should have >= 8 composite parts`);
    assert.ok(metrics.estimatedTriangles > 100, `${specimen.id} should have realistic triangle count`);
  }
});

test('normalizeBlueprintToGround shifts floating parts down to y = 0 and centers X/Z', () => {
  const floating = sanitizeBlueprintFromAI({
    id: 'test-float',
    name: 'Floating Box',
    parts: [
      {
        id: 'p1',
        name: 'Body',
        role: 'primary',
        geometry: 'box',
        position: [3.0, 2.5, -4.0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        dimensions: { width: 1, height: 1, depth: 1 },
        material: { color: '#ffffff', roughness: 0.5, metalness: 0.2, finish: 'matte_polymer' },
        explodeVector: [0, 0, 0],
      },
    ],
  });

  const grounded = normalizeBlueprintToGround(floating);
  const metrics = computeBlueprintMetrics(grounded, 'godot');
  assert.equal(metrics.boundingBox.min[1], 0);
  assert.equal(metrics.boundingBox.max[1], 1);
  assert.equal(grounded.parts[0].position[0], 0);
  assert.equal(grounded.parts[0].position[2], 0);
});

test('convertPointForEngine converts coordinates accurately for Unity, Unreal, Blender, and Godot', () => {
  const canonical: [number, number, number] = [0.5, 1.2, 0.3];

  assert.deepEqual(convertPointForEngine(canonical, 'godot'), [0.5, 1.2, 0.3]);
  assert.deepEqual(convertPointForEngine(canonical, 'unity'), [-0.5, 1.2, 0.3]);
  assert.deepEqual(convertPointForEngine(canonical, 'unreal'), [30, 50, 120]);
  assert.deepEqual(convertPointForEngine(canonical, 'blender'), [0.5, -0.3, 1.2]);
});

test('computeContourFromAlphaMask measures symmetric silhouette accurately', () => {
  const w = 20;
  const h = 20;
  const mask = new Uint8Array(w * h);
  // Paint a symmetric vertical pillar centered at x=6..13, y=2..17
  for (let y = 2; y <= 17; y++) {
    for (let x = 6; x <= 13; x++) {
      mask[y * w + x] = 1;
    }
  }

  const result = computeContourFromAlphaMask(mask, w, h, 8);
  assert.equal(result.symmetryScoreX, 1);
  assert.equal(result.contourProfile.length, 8);
  assert.ok(result.foregroundCoverage > 0.3 && result.foregroundCoverage < 0.35);
  assert.ok(Math.abs(result.boundingBoxNorm.w - 0.4) < 0.01);
  assert.ok(Math.abs(result.boundingBoxNorm.h - 0.8) < 0.01);
});

test('sanitizeBlueprintFromAI clamps invalid material and geometry inputs safely', () => {
  const sanitized = sanitizeBlueprintFromAI({
    name: 'Malicious Spec',
    parts: [
      {
        geometry: 'nonexistent',
        position: [999, -999, NaN],
        dimensions: { width: -5, height: 100 },
        material: { color: 'not-a-hex', roughness: 9, metalness: -2 },
      },
    ],
  });

  assert.equal(sanitized.parts[0].geometry, 'box');
  assert.equal(sanitized.parts[0].material.color, '#94a3b8');
  assert.equal(sanitized.parts[0].material.roughness, 1);
  assert.equal(sanitized.parts[0].material.metalness, 0);
});

test('buildDefaultBlueprintSvg outputs layered <g> groups and dimension text', () => {
  const svg = buildDefaultBlueprintSvg(STARTER_SPECIMENS[0]);
  assert.ok(svg.includes('<svg'));
  assert.ok(svg.includes('data-layer-name="Front Elevation (XY)"'));
  assert.ok(svg.includes('data-layer-name="Dimension Callouts"'));
  assert.ok(svg.includes('50mm f/1.4 Cinema Prime Lens'));
});

test('cosineSimilarity and rankBySimilarity rank closest embedding first', () => {
  assert.ok(Math.abs(cosineSimilarity([1, 0, 0], [1, 0, 0]) - 1) < 1e-6);
  assert.ok(Math.abs(cosineSimilarity([1, 0, 0], [0, 1, 0]) - 0) < 1e-6);

  const ranked = rankBySimilarity([1, 0.2, 0], [
    { item: 'far', vector: [0, 0, 1] },
    { item: 'close', vector: [0.98, 0.19, 0] },
    { item: 'medium', vector: [0.5, 0.5, 0.5] },
  ]);

  assert.equal(ranked[0].item, 'close');
  assert.equal(ranked[2].item, 'far');
  assert.ok(ranked[0].similarity > ranked[1].similarity);
});

// 3D 압축(glb.mjs): 작은 진짜 GLB 로 Draco 압축·풀기와 실패 처리를 확인합니다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Document, NodeIO } from '@gltf-transform/core';
import { compressGlb, countVertices } from './glb.mjs';

// 삼각형 하나짜리 GLB (위치·법선·UV)
export async function tinyGlb() {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', acc('VEC3', new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1])))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array([0, 0, 1, 0, 0, 1])))
    .setIndices(acc('SCALAR', new Uint16Array([0, 1, 2])));
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
  return Buffer.from(await new NodeIO().writeBinary(doc));
}

test('Draco 고정밀로 압축하면 Draco 확장이 붙고, 다시 풀어도 정점 수가 같다', async () => {
  const raw = await tinyGlb();
  const out = await compressGlb(raw, 'draco');
  assert.equal(out.compression, 'draco-hq');
  assert.equal(out.originalBytes, raw.length);
  assert.match(out.glb.subarray(0, 4).toString('latin1'), /^glTF$/);
  assert.ok(out.glb.includes('KHR_draco_mesh_compression'));
  assert.equal(await countVertices(out.glb), 3);
  // 이미 Draco 면 다시 압축하지 않음
  const again = await compressGlb(out.glb, 'draco');
  assert.equal(again.compression, 'draco');
  assert.equal(again.glb, out.glb);
});

test("'none' 이면 그대로, 잘못된 값·GLB 가 아닌 파일은 오류", async () => {
  const raw = await tinyGlb();
  const none = await compressGlb(raw, 'none', { maxVertices: 0 });
  assert.equal(none.glb, raw);
  assert.equal(none.compression, null);
  await assert.rejects(compressGlb(raw, 'zip'), /FIGURE_GLB_COMPRESS/);
  await assert.rejects(compressGlb(Buffer.from('glTF-binary'), 'draco'));
});

// 정점 n×n 격자(약간 굴곡) GLB
async function gridGlb(n) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
  const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx = new Uint32Array((n - 1) * (n - 1) * 6);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    pos.set([x / (n - 1), y / (n - 1), 0.05 * Math.sin(x / 4) * Math.cos(y / 5)], i * 3);
    uv.set([x / (n - 1), y / (n - 1)], i * 2);
  }
  let k = 0;
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
    const a = y * n + x;
    idx.set([a, a + 1, a + n, a + 1, a + n + 1, a + n], k); k += 6;
  }
  const prim = doc.createPrimitive().setAttribute('POSITION', acc('VEC3', pos)).setAttribute('TEXCOORD_0', acc('VEC2', uv)).setIndices(acc('SCALAR', idx));
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
  return Buffer.from(await new NodeIO().writeBinary(doc));
}

test('정점이 maxVertices 보다 많으면 줄이고 압축한다 (이미 Draco 여도 다시 줄임)', async () => {
  const raw = await gridGlb(100);   // 10,000 정점
  const out = await compressGlb(raw, 'draco', { maxVertices: 2000 });
  assert.equal(out.originalVertices, 10000);
  assert.ok(out.vertices <= 2200 && out.vertices >= 1000, `정점 ${out.vertices}`);
  assert.equal(await countVertices(out.glb), out.vertices);
  assert.ok(out.glb.includes('KHR_draco_mesh_compression'));
  // 줄이지 않는 설정이면 정점 그대로
  const keep = await compressGlb(raw, 'draco', { maxVertices: 0 });
  assert.equal(keep.vertices, 10000);
  // 예전에 줄이지 않고 압축만 한 파일(Storage 의 기존 모델)도 다시 줄일 수 있음
  const again = await compressGlb(keep.glb, 'draco', { maxVertices: 2000 });
  assert.equal(again.compression, 'draco-hq');
  assert.ok(again.vertices <= 2200);
  // 'none' 이어도 줄이기는 하고, Draco 없이 저장
  const plain = await compressGlb(raw, 'none', { maxVertices: 2000 });
  assert.equal(plain.compression, null);
  assert.ok(plain.vertices <= 2200);
  assert.ok(!plain.glb.includes('KHR_draco_mesh_compression'));
  await assert.rejects(compressGlb(raw, 'draco', { maxVertices: -1 }), /FIGURE_GLB_MAX_VERTS/);
});

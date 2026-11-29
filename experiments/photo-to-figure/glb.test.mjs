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
  const none = await compressGlb(raw, 'none');
  assert.equal(none.glb, raw);
  assert.equal(none.compression, null);
  await assert.rejects(compressGlb(raw, 'zip'), /FIGURE_GLB_COMPRESS/);
  await assert.rejects(compressGlb(Buffer.from('glTF-binary'), 'draco'));
});

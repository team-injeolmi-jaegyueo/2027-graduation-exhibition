// 3D 모델(GLB) 줄이기·압축: 정점이 maxVertices 보다 많으면 meshoptimizer 로 줄이고(텍스처는 그대로), 형상 데이터를 Draco 로 압축합니다.
// NO23(2026-11-29) 시험: 43.6MB → 6.6MB, 같은 카메라 렌더에서 원본과 눈에 띄게 다른 픽셀 0.03% (README "3D 압축").
// 2026-11-30: 75만 정점은 라즈베리파이 결과 화면에서 랙이 심해 기본 30만으로 줄임. 31만은 원본과 다른 픽셀 0.5%, 16만부터 옷 경계에 깨짐 (README "3D 정점 줄이기").
// 보는 쪽(three.js)은 GLTFLoader 에 DRACOLoader 를 연결해야 합니다.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { draco, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import draco3d from 'draco3dgltf';

// 'draco' = 고정밀(위치 16비트·법선 12비트·UV 14비트), 'none' = 압축 안 함
export const GLB_COMPRESS = ['draco', 'none'];
export const GLB_MAX_VERTICES = 300000;
const DRACO_HQ = { method: 'edgebreaker', encodeSpeed: 5, decodeSpeed: 5, quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 14 };
// 줄일 때 허용하는 모양 오차(모델 크기 대비). 목표 정점 수에 먼저 닿도록 넉넉히 둠
const SIMPLIFY_ERROR = 0.02;

let ioPromise = null;
function io() {
  ioPromise ??= (async () => new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
  }))();
  return ioPromise;
}

function vertexCount(doc) {
  let n = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) n += prim.getAttribute('POSITION')?.getCount() ?? 0;
  return n;
}

// glb: Buffer. maxVertices: 이보다 많으면 줄임(0 = 줄이지 않음)
// 반환: { glb: Buffer, compression: 'draco-hq' | 'draco' | null, originalBytes, vertices, originalVertices }
// 이미 Draco 로 압축돼 있고 정점도 maxVertices 이하면 그대로 돌려줍니다.
export async function compressGlb(glb, mode = 'draco', { maxVertices = GLB_MAX_VERTICES } = {}) {
  if (!GLB_COMPRESS.includes(mode)) throw new Error(`FIGURE_GLB_COMPRESS 는 ${GLB_COMPRESS.join('·')} 중 하나여야 합니다: ${mode}`);
  if (!(Number.isInteger(maxVertices) && maxVertices >= 0)) throw new Error(`FIGURE_GLB_MAX_VERTS 는 0 이상의 정수여야 합니다: ${maxVertices}`);
  const originalBytes = glb.length;
  if (mode === 'none' && maxVertices === 0) return { glb, compression: null, originalBytes, vertices: null, originalVertices: null };   // 아무것도 안 함(읽지도 않음)
  const nio = await io();
  const doc = await nio.readBinary(new Uint8Array(glb.buffer, glb.byteOffset, glb.byteLength));
  const originalVertices = vertexCount(doc);
  const isDraco = doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'KHR_draco_mesh_compression');
  const reduce = maxVertices > 0 && originalVertices > maxVertices;
  if (!reduce && (mode === 'none' || isDraco)) {
    return { glb, compression: isDraco ? 'draco' : null, originalBytes, vertices: originalVertices, originalVertices };
  }
  if (reduce) {
    await MeshoptSimplifier.ready;
    await doc.transform(weld());
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: maxVertices / vertexCount(doc), error: SIMPLIFY_ERROR }));
  }
  if (mode === 'draco') await doc.transform(draco(DRACO_HQ));
  else doc.getRoot().listExtensionsUsed().filter((e) => e.extensionName === 'KHR_draco_mesh_compression').forEach((e) => e.dispose());
  return {
    glb: Buffer.from(await nio.writeBinary(doc)), compression: mode === 'draco' ? 'draco-hq' : null,
    originalBytes, vertices: vertexCount(doc), originalVertices,
  };
}

// 시험용: 압축된 GLB 를 다시 읽어 정점 수를 셉니다 (풀 수 있는지 확인)
export async function countVertices(glb) {
  return vertexCount(await (await io()).readBinary(new Uint8Array(glb.buffer, glb.byteOffset, glb.byteLength)));
}

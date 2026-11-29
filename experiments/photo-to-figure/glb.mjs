// 3D 모델(GLB) 압축: 면 수·텍스처는 그대로 두고 형상 데이터만 Draco로 압축합니다.
// NO23(2026-11-29) 시험: 43.6MB → 6.6MB, 같은 카메라 렌더에서 원본과 눈에 띄게 다른 픽셀 0.03% (README "3D 압축").
// 보는 쪽(three.js)은 GLTFLoader 에 DRACOLoader 를 연결해야 합니다.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { draco } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';

// 'draco' = 고정밀(위치 16비트·법선 12비트·UV 14비트), 'none' = 압축 안 함
export const GLB_COMPRESS = ['draco', 'none'];
const DRACO_HQ = { method: 'edgebreaker', encodeSpeed: 5, decodeSpeed: 5, quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 14 };

let ioPromise = null;
function io() {
  ioPromise ??= (async () => new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
  }))();
  return ioPromise;
}

// glb: Buffer. 반환: { glb: Buffer, compression: 'draco-hq' | null, originalBytes }
// 이미 Draco 로 압축된 파일은 그대로 돌려줍니다.
export async function compressGlb(glb, mode = 'draco') {
  if (!GLB_COMPRESS.includes(mode)) throw new Error(`FIGURE_GLB_COMPRESS 는 ${GLB_COMPRESS.join('·')} 중 하나여야 합니다: ${mode}`);
  const originalBytes = glb.length;
  if (mode === 'none') return { glb, compression: null, originalBytes };
  const nio = await io();
  const doc = await nio.readBinary(new Uint8Array(glb.buffer, glb.byteOffset, glb.byteLength));
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'KHR_draco_mesh_compression')) {
    return { glb, compression: 'draco', originalBytes };
  }
  await doc.transform(draco(DRACO_HQ));
  return { glb: Buffer.from(await nio.writeBinary(doc)), compression: 'draco-hq', originalBytes };
}

// 시험용: 압축된 GLB 를 다시 읽어 정점 수를 셉니다 (풀 수 있는지 확인)
export async function countVertices(glb) {
  const doc = await (await io()).readBinary(new Uint8Array(glb.buffer, glb.byteOffset, glb.byteLength));
  let n = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) n += prim.getAttribute('POSITION')?.getCount() ?? 0;
  return n;
}

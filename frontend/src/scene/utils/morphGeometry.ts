import * as THREE from "three";
import { MeshSurfaceSampler, mergeBufferGeometries } from "three-stdlib";

export const MORPH_MODEL_HEIGHT = 2.75;

export type SurfaceSamples = {
  positions: Float32Array;
  normals: Float32Array;
};

export type NormalizedModel = {
  object: THREE.Group;
  geometry: THREE.BufferGeometry;
};

/**
 * Clone a GLB into the same centered, world-space transform used by its
 * sampling geometry. Reading through BufferAttribute dequantizes normalized
 * Int16 positions before the node transforms are applied.
 */
export function normalizeModel(
  source: THREE.Group,
  targetHeight = MORPH_MODEL_HEIGHT,
): NormalizedModel {
  const model = source.clone(true);
  model.updateMatrixWorld(true);

  const geometries: THREE.BufferGeometry[] = [];
  const vertex = new THREE.Vector3();

  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;

    const transformed = object.geometry.index
      ? object.geometry.toNonIndexed()
      : object.geometry.clone();
    const sourcePosition = transformed.getAttribute("position");
    const worldPositions = new Float32Array(sourcePosition.count * 3);

    for (let index = 0; index < sourcePosition.count; index += 1) {
      vertex.fromBufferAttribute(sourcePosition, index).applyMatrix4(object.matrixWorld);
      vertex.toArray(worldPositions, index * 3);
    }

    const positionOnly = new THREE.BufferGeometry();
    positionOnly.setAttribute("position", new THREE.BufferAttribute(worldPositions, 3));
    geometries.push(positionOnly);
    transformed.dispose();
  });

  const geometry = mergeBufferGeometries(geometries, false);
  geometries.forEach((part) => part.dispose());

  if (!geometry) {
    throw new Error("The morph model does not contain sampleable mesh geometry.");
  }

  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  const center = bounds?.getCenter(new THREE.Vector3());
  const size = bounds?.getSize(new THREE.Vector3());

  if (!bounds || !center || !size || !Number.isFinite(size.y) || size.y <= 0) {
    geometry.dispose();
    throw new Error("The morph model has invalid surface bounds.");
  }

  const scale = targetHeight / size.y;
  geometry.translate(-center.x, -center.y, -center.z);
  geometry.scale(scale, scale, scale);

  const object = new THREE.Group();
  object.name = "normalized-garment";
  object.scale.setScalar(scale);
  object.position.copy(center).multiplyScalar(-scale);
  object.add(model);

  return { object, geometry };
}

const surfaceSampleCache = new Map<string, SurfaceSamples>();

/** Share sampled surfaces between the two clipped views without sampling twice. */
export function getCachedSurfaceSamples(source: THREE.Group, count: number): SurfaceSamples {
  const key = `${source.uuid}:${count}`;
  const cached = surfaceSampleCache.get(key);
  if (cached) return cached;

  const normalized = normalizeModel(source);
  try {
    const samples = sampleModelSurface(normalized.geometry, count);
    surfaceSampleCache.set(key, samples);
    return samples;
  } finally {
    normalized.geometry.dispose();
  }
}

export function sampleModelSurface(
  geometry: THREE.BufferGeometry,
  count: number,
): SurfaceSamples {
  const sampler = new MeshSurfaceSampler(new THREE.Mesh(geometry)).build();
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let index = 0; index < count; index += 1) {
    sampler.sample(point, normal);
    point.toArray(positions, index * 3);
    normal.toArray(normals, index * 3);
  }

  return { positions, normals };
}

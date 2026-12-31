import * as T from "three";

// Tile furniture shares draw calls. A single lamp in the camera used to
// submit every other lamp in the 500 m tile, including those behind us.
// Keep the full instance buffers and move the visible rows to the front.
function swap(attribute: T.InstancedBufferAttribute, a: number, b: number) {
  const v = attribute.array,
    stride = attribute.itemSize;
  for (let i = 0; i < stride; i++) {
    const p = a * stride + i,
      q = b * stride + i,
      value = v[p];
    v[p] = v[q];
    v[q] = value;
  }
}

export class VisibleProps {
  private cameraAt = new T.Vector3(Infinity, 0, 0);
  private rotation = new T.Quaternion();
  private aspect = 0;
  private fov = 0;
  private far = 0;
  private view = new T.Frustum();
  private matrix = new T.Matrix4();
  private sphere = new T.Sphere();

  invalidate() {
    this.aspect = 0;
  }
  update(camera: T.PerspectiveCamera, far: number) {
    if (
      this.aspect === camera.aspect &&
      Math.abs(this.fov - camera.fov) < 3 &&
      Math.abs(this.far - far) < 12 &&
      this.cameraAt.distanceToSquared(camera.position) < 81 &&
      Math.abs(this.rotation.dot(camera.quaternion)) > 0.9987
    )
      return false;
    this.aspect = camera.aspect;
    this.fov = camera.fov;
    this.far = far;
    this.cameraAt.copy(camera.position);
    this.rotation.copy(camera.quaternion);
    camera.updateMatrixWorld();
    this.view.setFromProjectionMatrix(
      this.matrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    return true;
  }

  filter(mesh: T.InstancedMesh) {
    // Preserve the full batch bounds even when the draw count reaches zero.
    if (!mesh.boundingSphere) mesh.computeBoundingSphere();
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const matrix = mesh.instanceMatrix,
      color = mesh.instanceColor;
    let count = 0,
      moved = false;
    for (let i = 0; i < matrix.count; i++) {
      mesh.getMatrixAt(i, this.matrix);
      this.sphere
        .copy(mesh.geometry.boundingSphere!)
        .applyMatrix4(this.matrix)
        .applyMatrix4(mesh.matrixWorld);
      const d = this.sphere.center.distanceTo(this.cameraAt);
      // The margin retains nearby shadow casters and covers small turns and
      // forward motion until the next refresh. Collision data is separate.
      if (d > this.far + this.sphere.radius + 30) continue;
      this.sphere.radius += 38 + 0.18 * d;
      if (!this.view.intersectsSphere(this.sphere)) continue;
      if (i !== count) {
        swap(matrix, i, count);
        if (color) swap(color, i, count);
        moved = true;
      }
      count++;
    }
    mesh.count = count;
    mesh.visible = count > 0;
    if (moved) {
      matrix.needsUpdate = true;
      if (color) color.needsUpdate = true;
    }
  }
}

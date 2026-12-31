import * as T from "three";
import type { RoadLighting } from "./RoadLighting";

// Use a local tangent plane at the player on the banked rally circuit,
// and the map datum in Free Roam. Exclude all road materials from the pass.
export class WetMirror {
  readonly target = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType });
  private reflected = new T.PerspectiveCamera();
  private textureMatrix = new T.Matrix4();
  private normal = new T.Vector3();
  private clip = new T.Plane();
  private view = new T.Vector3();
  private look = new T.Vector3();
  private q = new T.Vector4();
  private previous?: RoadLighting;
  resize(gl: T.WebGLRenderer, ultra: boolean) {
    const d = gl.getDrawingBufferSize(new T.Vector2()),
      factor = ultra ? 0.5 : 0.35;
    this.target.setSize(
      Math.max(1, Math.floor(d.x * factor)),
      Math.max(1, Math.floor(d.y * factor)),
    );
  }
  draw(
    gl: T.WebGLRenderer,
    scene: T.Scene,
    source: T.PerspectiveCamera,
    sky: T.Object3D,
    road: RoadLighting,
    position: T.Vector3,
    rotation: T.Quaternion,
    flat: boolean,
  ) {
    if (this.previous !== road) this.previous?.reflect(null);
    this.previous = road;
    const n = this.normal.set(0, 1, 0);
    if (!flat) n.applyQuaternion(rotation);
    const origin = position.clone();
    origin.y = flat ? 0 : position.y - 0.025;
    const eye = this.view.subVectors(source.position, origin);
    if (eye.dot(n) <= 0.04) {
      road.reflect(null);
      return;
    }
    const c = this.reflected;
    c.position.copy(eye.reflect(n).add(origin));
    const direction = source.getWorldDirection(this.look).reflect(n);
    c.up.set(0, 1, 0).applyQuaternion(source.quaternion).reflect(n);
    c.lookAt(direction.add(c.position));
    c.updateMatrixWorld();
    c.projectionMatrix.copy(source.projectionMatrix);
    // Oblique near clip plane prevents the underside of slabs from
    // appearing in the reflected scene. Projection XY is unaffected.
    this.clip
      .setFromNormalAndCoplanarPoint(n, origin)
      .applyMatrix4(c.matrixWorldInverse);
    const clip = new T.Vector4(
      ...this.clip.normal.toArray(),
      this.clip.constant,
    );
    const proj = c.projectionMatrix.elements;
    this.q.set(
      (Math.sign(clip.x) + proj[8]) / proj[0],
      (Math.sign(clip.y) + proj[9]) / proj[5],
      -1,
      (1 + proj[10]) / proj[14],
    );
    clip.multiplyScalar(2 / clip.dot(this.q));
    proj[2] = clip.x;
    proj[6] = clip.y;
    proj[10] = clip.z + 1;
    proj[14] = clip.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.textureMatrix.multiplyMatrices(
      c.projectionMatrix,
      c.matrixWorldInverse,
    );
    const hidden: T.Object3D[] = [];
    scene.traverseVisible((o) => {
      if (
        (o instanceof T.Mesh &&
          (o.material.userData?.asphalt || o.userData.skipReflection)) ||
        o instanceof T.LineSegments
      )
        hidden.push(o);
    });
    for (const obj of hidden) obj.visible = false;
    const prev = gl.getRenderTarget(),
      shadow = gl.shadowMap.autoUpdate,
      old = sky.position.clone();
    gl.shadowMap.autoUpdate = false;
    sky.position.copy(c.position);
    try {
      gl.setRenderTarget(this.target);
      gl.render(scene, c);
    } finally {
      gl.setRenderTarget(prev);
      gl.shadowMap.autoUpdate = shadow;
      sky.position.copy(old);
      for (const obj of hidden) obj.visible = true;
    }
    road.reflect(this.target.texture, this.textureMatrix);
  }
  dispose() {
    this.previous?.reflect(null);
    this.target.dispose();
  }
}

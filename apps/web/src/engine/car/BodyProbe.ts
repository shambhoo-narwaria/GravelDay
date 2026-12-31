import * as T from "three";

// Capture one face per High frame, two on Ultra. Publish only complete
// cubemaps so the paint never sees uninitialized faces during a turn.
export class BodyProbe {
  private target: T.WebGLCubeRenderTarget;
  private cube: T.CubeCamera;
  private baker: T.PMREMGenerator;
  private baked?: T.WebGLRenderTarget;
  private faces = 0;
  private owner?: T.Object3D;
  private last = new T.Vector3(Infinity, 0, 0);
  private light = -1;
  constructor(
    private gl: T.WebGLRenderer,
    readonly ultra: boolean,
  ) {
    this.target = new T.WebGLCubeRenderTarget(ultra ? 256 : 128, {
      type: T.HalfFloatType,
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
    });
    this.cube = new T.CubeCamera(0.5, 220, this.target);
    this.cube.coordinateSystem = gl.coordinateSystem;
    this.cube.updateCoordinateSystem();
    this.baker = new T.PMREMGenerator(gl);
  }
  get rear() {
    return this.baked ? this.target.texture : undefined;
  }
  private bind(tex: T.Texture | null) {
    const mats = this.owner?.userData.reflect as
      | Set<T.MeshStandardMaterial>
      | undefined;
    if (mats)
      for (const m of mats) {
        if (m.envMap === tex) continue;
        m.envMap = tex;
        m.needsUpdate = true;
      }
  }
  capture(world: T.Scene, sky: T.Object3D, car: T.Object3D, light: number) {
    if (this.owner !== car) {
      this.bind(null);
      this.owner = car;
      this.faces = 0;
      this.light = -1;
    }
    if (this.faces === 0) {
      if (
        this.last.distanceToSquared(car.position) < 0.02 &&
        this.light === light &&
        this.baked
      ) {
        this.bind(this.baked.texture);
        return;
      }
      this.last.copy(car.position);
      this.light = light;
      this.cube.position.copy(car.position);
      this.cube.position.y += 1.2;
      this.cube.updateMatrixWorld(true);
    }
    const gl = this.gl,
      old = gl.getRenderTarget(),
      prev = gl.shadowMap.autoUpdate;
    const visible = car.visible;
    const original = sky.position.clone(),
      scale = sky.scale.x;
    const rain = sky.children[0],
      rainVisible = rain.visible;
    rain.visible = false;
    sky.position.copy(this.cube.position);
    sky.scale.setScalar(0.12);
    gl.shadowMap.autoUpdate = false;
    car.visible = false;
    try {
      for (let j = 0; j < (this.ultra ? 2 : 1); j++) {
        const face = this.faces++;
        this.target.texture.generateMipmaps = face === 5;
        gl.setRenderTarget(this.target, face);
        gl.render(world, this.cube.children[face] as T.Camera);
      }
    } finally {
      gl.setRenderTarget(old);
      gl.shadowMap.autoUpdate = prev;
      sky.position.copy(original);
      sky.scale.setScalar(scale);
      rain.visible = rainVisible;
      car.visible = visible;
    }
    if (this.faces === 6) {
      this.faces = 0;
      this.baked = this.baker.fromCubemap(this.target.texture, this.baked);
      this.baked.texture.userData.sharedPBR = true;
      this.bind(this.baked.texture);
    }
  }
  dispose() {
    this.bind(null);
    this.target.dispose();
    this.baked?.dispose();
    this.baker.dispose();
  }
}

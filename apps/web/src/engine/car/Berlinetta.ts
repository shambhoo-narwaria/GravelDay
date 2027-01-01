import * as T from "three";
import type { Vehicle } from "@gravelday/shared";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { texture } from "../Renderer";
import type { Kit, Wheels } from "./HeroCarBuilder";
import { HERO_CABIN, type CabinOccupants } from "./CabinOccupants";

// The instrument panel, plate and lamp coordinates are in the source GLB's
// coordinate system. They scale with the model and never touch the simulation.
// Copy just the reflective insert. The car's own cubemap already sees the
// road behind the driver, so this mirror requires no extra scene render.
function mirrorInsert(scene: T.Group, root: T.Group) {
  const chrome = scene.getObjectByName("chrome");
  if (!(chrome instanceof T.Mesh)) return;
  scene.updateWorldMatrix(true, true);
  const toCar = scene.matrixWorld.clone().invert().multiply(chrome.matrixWorld);
  const points: number[] = [],
    coords: number[] = [];
  const { index, attributes } = chrome.geometry as T.BufferGeometry;
  const p = attributes.position;
  const vertices = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  for (let i = 0; i < (index?.count ?? p.count); i += 3) {
    let valid = true;
    for (let k = 0; k < 3; k++) {
      const v = vertices[k]
        .fromBufferAttribute(p, index ? index.getX(i + k) : i + k)
        .applyMatrix4(toCar);
      if (
        Math.abs(v.x) > 0.15 ||
        v.y < 1.04 ||
        v.y > 1.14 ||
        v.z < -0.34 ||
        v.z > -0.23
      ) {
        valid = false;
        break;
      }
    }
    if (valid)
      for (const v of vertices) {
        points.push(v.x, v.y, v.z + 0.0015);
        coords.push((v.x + 0.126) / 0.238, (v.y - 1.063) / 0.057);
      }
  }
  if (!points.length) return;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(coords, 2));
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { rear: { value: null as T.CubeTexture | null } },
    vertexShader: `varying vec3 direction;
    void main(){
      direction=mat3(modelMatrix)*vec3((uv.x-.5)*1.26,(uv.y-.5)*.37-.044,1.);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `uniform samplerCube rear;
    varying vec3 direction;
    void main(){
      gl_FragColor=vec4(textureCube(rear,normalize(direction)).rgb*vec3(.78,.86,.91),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const insert = new T.Mesh(geometry, material);
  insert.name = "Mirror insert";
  insert.visible = false;
  scene.add(insert);
  root.userData.rearView = (cube?: T.CubeTexture) => {
    insert.visible = !!cube && root.userData.inCabin;
    material.uniforms.rear.value = cube ?? null;
  };
}

function instruments(scene: T.Group) {
  const display = texture(512, 176, () => {});
  const c = (display.image as HTMLCanvasElement).getContext("2d")!;
  const panel = new T.Mesh(
    new T.PlaneGeometry(0.275, 0.106),
    new T.MeshBasicMaterial({ map: display }),
  );
  panel.position.set(-0.346, 0.858, -0.486);
  panel.rotation.x = -0.28;
  panel.name = "Driver display";
  scene.add(panel);
  let previous = "";
  return (v: Vehicle, visible: boolean) => {
    panel.visible = visible;
    if (!visible) return;
    const speed = Math.round(Math.abs(v.forwardSpeedKmh));
    const gear = v.gear < 0 ? "R" : v.gear === 0 ? "N" : String(v.gear);
    const rpm = Math.round(v.rpm / 100) * 100;
    const key = speed + " " + gear + " " + rpm;
    if (key === previous) return;
    previous = key;
    c.fillStyle = "#14191d";
    c.fillRect(0, 0, 512, 176);
    c.beginPath();
    c.roundRect(3, 2, 506, 172, 36);
    c.fillStyle = "#070a0d";
    c.fill();
    c.strokeStyle = "#515861";
    c.lineWidth = 4;
    c.stroke();
    c.textAlign = "center";
    c.lineWidth = 4;
    for (const x of [83, 429]) {
      c.beginPath();
      c.arc(x, 92, 67, 2.36, 7.07);
      c.strokeStyle = "#979fa3";
      c.stroke();
      for (let i = 0; i <= 24; i++) {
        const a = 2.36 + i * 0.1963;
        c.strokeStyle = i >= 20 ? "#fe392b" : "#dee9ee";
        c.beginPath();
        c.moveTo(x + Math.cos(a) * 64, 92 + Math.sin(a) * 64);
        c.lineTo(
          x + Math.cos(a) * (i % 4 ? 57 : 49),
          92 + Math.sin(a) * (i % 4 ? 57 : 49),
        );
        c.stroke();
      }
      const t =
        x === 83
          ? Math.min(1, speed / v.topSpeedKmh)
          : Math.min(1, rpm / v.maxRpm);
      c.strokeStyle = "#ff3924";
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(x, 92);
      c.lineTo(
        x + Math.cos(2.36 + t * 4.71) * 59,
        92 + Math.sin(2.36 + t * 4.71) * 59,
      );
      c.stroke();
      c.fillStyle = "#f0c24a";
      c.font = "bold 20px Arial";
      c.fillText(x === 83 ? "KM/H" : "×1000", x, 141);
    }
    c.fillStyle = "#c8a45d";
    c.font = "bold 12px Arial";
    c.fillText("SAM NARWARIA EDITION", 256, 22);
    c.font = "bold 74px Arial";
    c.fillStyle = "#e9eff2";
    c.fillText(String(speed), 256, 94);
    c.font = "bold 42px Arial";
    c.fillStyle = "#ffbf33";
    c.fillText(gear, 256, 145);
    display.needsUpdate = true;
  };
}

export function fitBerlinetta(
  scene: T.Group,
  root: T.Group,
  wheels: Wheels,
  kit: Kit,
  compact: boolean,
) {
  const wheel = scene.getObjectByName("steering_wheel");
  const initial = wheel?.quaternion.clone(),
    axis = new T.Vector3(0, 1, 0),
    turn = new T.Quaternion();
  const eye = new T.Object3D();
  eye.name = "Driver eye";
  eye.position.set(-0.346, 1.022, 0.064);
  eye.rotation.x = -0.046;
  scene.add(eye);
  root.userData.driver = eye;
  (root.userData.occupants as CabinOccupants | undefined)?.applyLayout(
    HERO_CABIN,
  );
  const gauge = instruments(scene);
  if (!compact) mirrorInsert(scene, root);
  const back = new T.Mesh(
    new T.BoxGeometry(0.545, 0.136, 0.021),
    new T.MeshStandardMaterial({ color: 0x151517, roughness: 0.44 }),
  );
  back.position.set(0, 0.598, 2.25);
  back.rotation.x = 0.145;
  const plate = new T.Mesh(new T.PlaneGeometry(0.52, 0.116), kit.plate);
  plate.position.z = 0.012;
  back.add(plate);
  scene.add(back);
  const caliper = new T.MeshStandardMaterial({
    color: 0xd33415,
    roughness: 0.34,
    metalness: 0.32,
  });
  const housing = new RoundedBoxGeometry(0.081, 0.219, 0.101, 2, 0.026);
  for (const { hub, front } of wheels) {
    const brake = new T.Mesh(housing, caliper);
    brake.name = "Fixed caliper";
    brake.position.set(
      Math.sign(hub.position.x) * 0.046,
      0.005,
      front ? 0.158 : -0.158,
    );
    hub.add(brake);
  }
  const reverse = new T.MeshBasicMaterial({ color: 0xfff4e9 });
  for (const [i, spot] of kit.spots.entries()) {
    const side = i === 0 ? -1 : 1;
    spot.position.set(side * 0.64, 0.585, -2.08);
    spot.userData.fixed = true;
    const light = new T.Mesh(new T.CircleGeometry(0.029, 12), reverse);
    light.position.set(side * 0.768, 0.877, 2.055);
    scene.add(light);
  }
  const glass: T.MeshStandardMaterial[] = [];
  for (const child of scene.children) {
    // Windows have a shared material on the original shell.
    child.traverse((o) => {
      if (o instanceof T.Mesh && o.material.name === "Glass_Gray")
        glass.push(o.material);
    });
  }
  root.userData.driveCabin = (v: Vehicle, cam: number) => {
    if (wheel && initial)
      wheel.quaternion
        .copy(initial)
        .multiply(turn.setFromAxisAngle(axis, -v.steerAngle * 3.3));
    root.userData.inCabin = cam === 3;
    gauge(v, cam === 3);
    for (const m of glass)
      m.opacity = cam === 3 ? 0.035 : compact ? 0.28 : 0.37;
    reverse.color.setScalar(v.gear < 0 ? 3.5 : 0.14);
  };
}

export function tuneBerlinetta(m: T.MeshStandardMaterial) {
  const name = m.name;
  if (/Leather_red/.test(name)) m.color.setHex(0x8b261c);
  else if (/Leather/.test(name)) m.color.setHex(0x332d2c);
  else if (/Interior_light/.test(name)) m.color.setHex(0x3c4044);
  else if (/Interior_dark|plastic_gray|Carpet/.test(name))
    m.color.setHex(0x232328);
  else if (/Carbon_Fiber/.test(name)) m.color.setHex(0x26292a);
  else if (/Tires/.test(name)) m.color.setHex(0x1c1d1f);
  else if (/metal_gray/.test(name)) m.color.setHex(0xd4d5d3);
  else return;
  m.metalness = /metal_gray/.test(name) ? 0.86 : 0.035;
  m.roughness = /metal_gray/.test(name)
    ? 0.238
    : /Carbon/.test(name)
      ? 0.36
      : /Leather/.test(name)
        ? 0.59
        : 0.82;
}

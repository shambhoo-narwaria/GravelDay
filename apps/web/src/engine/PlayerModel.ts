import * as T from "three";
import {dispose} from "./Renderer";
declare const __PLAYER_CAR__:boolean;
export type Wheels={hub:T.Group;front:boolean}[];
type Kit={paint:T.MeshPhysicalMaterial;glass:T.MeshPhysicalMaterial;lens:T.MeshStandardMaterial;brake:T.MeshStandardMaterial;reverse:T.MeshStandardMaterial};
// Vite checks for the optional file on start/build, avoiding failed requests
// and HTML fallback responses in installations shipping only the stock car.
export async function playerSlot(root:T.Group,body:T.Group,stock:T.Group,length:number,kit:Kit,wheels:Wheels){
  if(typeof __PLAYER_CAR__==="undefined"||!__PLAYER_CAR__)return;
  let live=true;
  root.userData.releaseModel=()=>{live=false};
  try{
    const [{GLTFLoader},{DRACOLoader}]=await Promise.all([
      import("three/examples/jsm/loaders/GLTFLoader.js"),import("three/examples/jsm/loaders/DRACOLoader.js")
    ]);
    const draco=new DRACOLoader().setDecoderPath("/draco/");
    const loader=new GLTFLoader().setDRACOLoader(draco);
    // Parse self-contained local binaries only.
    const manager=new T.LoadingManager();
    manager.setURLModifier(url=>{
      if(!url.startsWith("blob:")&&!url.startsWith("data:")&&new URL(url,location.href).origin!==location.origin)throw Error("Embed car textures");
      return url;
    });
    loader.manager=manager;
    const asset=await loader.loadAsync("/models/cars/player-car.glb").finally(()=>draco.dispose());
    const scene=asset.scene;
    if(!live){dispose(scene);return;}
    const box=new T.Box3().setFromObject(scene),size=box.getSize(new T.Vector3());
    if(!Number.isFinite(size.length())||Math.min(size.x,size.y,size.z)<.01){dispose(scene);return}
    const anchor=new T.Group();
    anchor.name="Imported car";
    const center=box.getCenter(new T.Vector3());
    anchor.add(scene);scene.position.sub(new T.Vector3(center.x,box.min.y,center.z));
    anchor.scale.set(2.04/size.x,Math.min(1.96/size.y,2*length/size.z),2*length/size.z);
    anchor.updateMatrixWorld(true);
    const wheelNodes:T.Object3D[]=[],discard=new Set<T.Material>();
    scene.traverse(o=>{
      if(/wheel_(fl|fr|rl|rr)/i.test(o.name)&&!wheelNodes.some(w=>w.getObjectById(o.id)))wheelNodes.push(o);
      if(!(o instanceof T.Mesh))return;
      o.castShadow=o.receiveShadow=true;
      const upgrade=(m:T.Material)=>{
        const name=o.name+" "+m.name;
        let replacement:T.Material|undefined;
        if(/window|glass|windshield/i.test(name))replacement=kit.glass;
        else if(/paint|bodywork|body[_ -]?colou?r/i.test(name))replacement=kit.paint;
        else if(/headlight|headlamp/i.test(name))replacement=kit.lens;
        else if(/brakelight|tail[_ -]?light/i.test(name))replacement=kit.brake;
        else if(/reverse/i.test(name))replacement=kit.reverse;
        if(replacement)discard.add(m);
        return replacement??m;
      };
      o.material=Array.isArray(o.material)?o.material.map(upgrade):upgrade(o.material);
    });
    for(const m of discard)m.dispose();
    const imported:Wheels=[];
    for(const node of wheelNodes){
      const pos=new T.Box3().setFromObject(node).getCenter(new T.Vector3());
      const hub=new T.Group();
      hub.position.copy(anchor.worldToLocal(pos));
      anchor.add(hub);hub.updateMatrixWorld(true);hub.attach(node);
      imported.push({hub,front:/wheel_f/i.test(node.name)});
    }
    if(!live){dispose(anchor);return}
    stock.visible=false;
    wheels.splice(0,wheels.length,...imported);
    body.add(anchor);
  }catch{
    // A malformed optional asset must not interrupt a drive.
  }
}

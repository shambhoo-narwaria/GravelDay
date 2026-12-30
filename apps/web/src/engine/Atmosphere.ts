import * as T from "three";
import {EffectComposer} from "three/examples/jsm/postprocessing/EffectComposer.js";
import {RenderPass} from "three/examples/jsm/postprocessing/RenderPass.js";
import {UnrealBloomPass} from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import {OutputPass} from "three/examples/jsm/postprocessing/OutputPass.js";
import type {MoodState} from "./moodPresets";

// Bake an HDR strip of windows, lit clouds and reflected street colours.
// The camera never sees this sphere. It only contributes image-based lighting.
export class Reflections {
  private maps:T.WebGLRenderTarget[]=[];
  private mixed:T.WebGLRenderTarget;
  private weights=new T.Vector3(-1,-1,-1);
  private quad:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
  private camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  constructor(private gl:T.WebGLRenderer){
    const generator=new T.PMREMGenerator(gl);
    const scene=new T.Scene();
    const sphere=new T.Mesh(new T.SphereGeometry(12,24,14),new T.ShaderMaterial({
      side:T.BackSide,depthWrite:false,toneMapped:false,
      uniforms:{sky:{value:new T.Color()},haze:{value:new T.Color()},neonStrip:{value:new T.Color()},warm:{value:new T.Color()}},
      vertexShader:`varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec3 v;uniform vec3 sky,haze,neonStrip,warm;
        void main(){
          vec3 d=normalize(v);float y=d.y;
          float a=atan(d.x,d.z)*5.093;
          float id=floor(a);float rnd=fract(sin(id*32.4)*8701.4);
          vec3 col=mix(haze,sky,smoothstep(0.,.7,y));
          float height=.08+.48*rnd;
          if(y<height){
            vec2 uv=vec2(fract(a)*7.,y*40.);
            float lit=step(.49,fract(sin(dot(floor(uv),vec2(6.,7.31)))*791.5));
            float pane=step(.2,fract(uv.x))*step(.24,fract(uv.y))*lit;
            col=sky*.26+mix(warm,haze,step(.5,rnd))*pane*1.7;
            if(abs(y-height+.04)<.016 || fract(a)<.053)col=4.6*mix(neonStrip,warm,rnd);
          }
          col+=warm*5.*smoothstep(.945,1.,dot(d,normalize(vec3(.65,.4,-.6))));
          col=mix((haze+warm)*.063,col,smoothstep(-.14,.02,y));
          gl_FragColor=vec4(col,1.);
        }`
    }));
    scene.add(sphere);
    for(const [sky,haze,sign,warm] of [
      [0x251c54,0xad527f,0xff2182,0xff9d42],
      [0x596984,0xbeccec,0x669dff,0xffbd78],
      [0x72beeb,0xffddab,0xffeca8,0xffe7bb],
    ]){
      const u=sphere.material.uniforms;
      u.sky.value.setHex(sky);u.haze.value.setHex(haze);u.neonStrip.value.setHex(sign);u.warm.value.setHex(warm);
      this.maps.push(generator.fromScene(scene,0,.1,60,{size:128}));
    }
    generator.dispose();sphere.geometry.dispose();sphere.material.dispose();
    // CubeUV maps use the same atlas layout. Interpolate the radiance only
    // during a transition, preserving the render target and shader variant.
    this.mixed=this.maps[0].clone();
    this.mixed.texture.mapping=T.CubeUVReflectionMapping;
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      depthTest:false,depthWrite:false,toneMapped:false,
      uniforms:{weights:{value:this.weights},night:{value:this.maps[0].texture},rain:{value:this.maps[1].texture},dawn:{value:this.maps[2].texture}},
      vertexShader:"varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader:`varying vec2 v;uniform vec3 weights;uniform sampler2D night,rain,dawn;
      void main(){gl_FragColor=vec4(texture2D(night,v).rgb*weights.x+texture2D(rain,v).rgb*weights.y+texture2D(dawn,v).rgb*weights.z,1.);}`
    }));
    this.quad.frustumCulled=false;
  }
  apply(s:MoodState){
    if(s.stars!==this.weights.x||s.wet!==this.weights.y||s.dawn!==this.weights.z){
      this.weights.set(s.stars,s.wet,s.dawn);
      const old=this.gl.getRenderTarget();
      this.gl.setRenderTarget(this.mixed);this.gl.render(this.quad,this.camera);this.gl.setRenderTarget(old);
    }
    return this.mixed.texture;
  }
  dispose(){
    this.quad.geometry.dispose();this.quad.material.dispose();
    this.mixed.dispose();for(const m of this.maps)m.dispose();
  }
}

export class Cinema{
  private chain:EffectComposer;
  private passes;
  readonly bloom=new UnrealBloomPass(new T.Vector2(1,1),.39,.41,1.1);
  constructor(gl:T.WebGLRenderer,world:T.Scene,camera:T.Camera){
    const ctx=gl.getContext() as WebGL2RenderingContext;
    const samples=ctx.getInternalformatParameter(ctx.RENDERBUFFER,ctx.RGBA16F,ctx.SAMPLES) as Int32Array|null;
    const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,samples:samples?.includes(4)?4:0});
    this.chain=new EffectComposer(gl,target);
    this.passes=[new RenderPass(world,camera),this.bloom,new OutputPass()];
    for(const pass of this.passes)this.chain.addPass(pass);
  }
  resize(gl:T.WebGLRenderer){
    const dimensions=gl.getDrawingBufferSize(new T.Vector2());
    this.chain.setPixelRatio(1);this.chain.setSize(dimensions.x,dimensions.y);
  }
  draw(){this.chain.render()}
  dispose(){for(const p of this.passes)p.dispose();this.chain.dispose()}
}

export class Rain extends T.LineSegments<T.BufferGeometry,T.ShaderMaterial>{
  constructor(){
    const data:number[]=[];
    for(let i=1;i<=1400;i++){
      const x=(i*13.37217%29)-14.5,z=-1-(i*9.723%31),y=i*7.227%18;
      data.push(x,y,z,x,y+.001,z);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(data,3));
    super(geometry,new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      uniforms:{phase:{value:0},density:{value:0}},
      vertexShader:`uniform float phase; varying float fade;
      void main(){
        float tail=mod(float(gl_VertexID),2.);
        vec3 p=position;
        float speed=10.+mod(abs(p.z),7.);
        p.y=mod(p.y-phase*speed,18.)-9.+tail*.32;
        p.x+=p.y*.19;
        fade=(.9-.62*tail)*smoothstep(1.,5.,-p.z);
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
      fragmentShader:`varying float fade; uniform float density;
      void main(){gl_FragColor=vec4(.54,.72,1.,density*fade*.28);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    }));
    this.frustumCulled=false;this.renderOrder=5;
  }
  change(s:MoodState,high:boolean,reduced:boolean){
    this.visible=s.wet>.002;
    this.geometry.setDrawRange(0,high&&!reduced?2800:960);
    this.material.uniforms.phase.value=performance.now()*(reduced?.00043:.001);
    this.material.uniforms.density.value=s.wet;
  }
}

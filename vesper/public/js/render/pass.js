// 全屏通道：一个三角形盖满屏幕，后期处理和贴图生成都用它。
import * as THREE from 'three';

const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); tri.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export class Pass {
  constructor(frag, uniforms = {}, defines = {}) {
    this.u = uniforms; this.mat = new THREE.ShaderMaterial({ uniforms, defines, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4( position.xy, 0., 1. ); }', fragmentShader: 'varying vec2 vUv;\n' + frag });
    this.mesh = new THREE.Mesh(tri, this.mat); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.scene.matrixWorldAutoUpdate = false;
  }
  render(r, target, layer) { if (layer === undefined) r.setRenderTarget(target); else r.setRenderTarget(target, layer); r.render(this.scene, fsCam); }
}
export const DEPTH = /* glsl */`
uniform sampler2D tDepth; uniform vec4 uProj; uniform vec2 uNF; uniform vec2 uS; uniform float uFr;
float linD( float d ) { return uNF.x * uNF.y / ( uNF.y - d * ( uNF.y - uNF.x ) ); }
float linZ( vec2 uv ) { return linD( texture2D( tDepth, uv * uS ).r ); }
vec3 viewPos( vec2 uv, float z ) { return vec3( ( uv * 2. - 1. ) * uProj.xy * z, - z ); }
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p + uFr * 5.588238, vec2( .06711056, .00583715 ) ) ) ); }
`;
// 上一帧这个点在屏幕哪里：静止的东西只看镜头，会动的（自己的车、附近的车、主角）再加上物体自己的位移
export const VEL = /* glsl */`
uniform mat4 uV2P, uObI[ 6 ], uObP[ 6 ]; uniform vec3 uObH[ 6 ]; uniform int uObN;
vec2 prevUV( vec2 uv, float z ) { /* 全程以镜头为原点，坐标不会大到丢精度 */
  vec4 w = vec4( viewPos( uv, z ), 1. ), p = uV2P * w;
  if ( z < 150. ) for ( int i = 0; i < 6; i ++ ) { if ( i >= uObN ) break; vec3 l = ( uObI[ i ] * w ).xyz; if ( all( lessThan( abs( l - vec3( 0., uObH[ i ].y, 0. ) ), uObH[ i ] ) ) ) { p = uObP[ i ] * vec4( l, 1. ); break; } }
  return p.xy / p.w * .5 + .5;
}
`;

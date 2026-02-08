import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

// --- 1. 环境初始化 ---
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xf2f2f2)

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000)
camera.position.set(12, 12, 12)

const renderer = new THREE.WebGLRenderer({ 
    antialias: true,
    logarithmicDepthBuffer: true // 处理微小物理间隙的关键
});
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.toneMapping =THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 2.2
document.body.appendChild(renderer.domElement)

// 光照系统
scene.add(new THREE.AmbientLight(0xffffff, 0.8))
const dirLight = new THREE.DirectionalLight(0xffffff, 1.2)
dirLight.position.set(10, 20, 10)
scene.add(dirLight)

// --- 2. 全局参数 ---
const clipParams = {
  height: { value: 5.0 },
  width: { value: 5.0 }, 
  depth: { value: 5.0 }, 
  edgeWidth: { value: 0.015 }
}

// --- 3. Shader 核心逻辑 ---
function injectShader(material: THREE.Material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uClipHeight = clipParams.height
    shader.uniforms.uClipWidth = clipParams.width
    shader.uniforms.uClipDepth = clipParams.depth
    shader.uniforms.uEdgeWidth = clipParams.edgeWidth

    shader.vertexShader = `
      varying vec3 vWorldPosition;
    ` + shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
       vWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;`
    );

    shader.fragmentShader = `
      uniform float uClipHeight;
      uniform float uClipWidth;
      uniform float uClipDepth;
      uniform float uEdgeWidth;
      varying vec3 vWorldPosition;
    ` + shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
      // 0.001 偏移量消除裁切边缘闪烁
      if (vWorldPosition.y > uClipHeight + 0.001 || 
          vWorldPosition.x > uClipWidth + 0.001 || 
          vWorldPosition.z > uClipDepth + 0.001) {
        discard;
      }
      `
    ).replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
      float hDist = abs(vWorldPosition.y - uClipHeight);
      float wDist = abs(vWorldPosition.x - uClipWidth);
      float dDist = abs(vWorldPosition.z - uClipDepth);

      if (hDist < uEdgeWidth || wDist < uEdgeWidth || dDist < uEdgeWidth) {
        gl_FragColor.rgb *= 0.65; // 模拟切面阴影
      }
      `
    );
  };
}

// --- 4. 遍历与层级逻辑 (重点修改材质参数) ---
const loader = new GLTFLoader()
loader.load('/20260202_skin_3D_2.glb', (gltf) => {
  const model = gltf.scene
  const box = new THREE.Box3().setFromObject(model)
  const min = box.min, max = box.max

  model.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh
      mesh.material = (mesh.material as THREE.Material).clone()
      const mat = mesh.material as THREE.MeshStandardMaterial
      
      // 启用双面渲染：这是实现裁切后“实心感”的关键，让你可以看到物体的背面（内壁）
      mat.side = THREE.DoubleSide 
      
      injectShader(mat)
      
      const name = mesh.name 
      
      // 1. 真皮层 (Dermis)：浅肉色，实心感
      if (name.includes("Dermis")) {
        mat.color.setHex(0xe06666) // 浅肉色 (Light Flesh)
        mat.roughness = 0.7        // 较低的粗糙度，保持一定的生物组织水润感
        mesh.renderOrder = 1
      }
      // 2. 表皮层 (Epidermis)：保持现状
      else if (name.includes("Epidermis")) {
        mat.color.setHex(0xdc7979) // 略深于真皮的肤色
        mesh.renderOrder = 2
      }
      // 3. 细胞层 (Cellular)：粗糙的粉色
      else if (name.includes("Cellular")) {
  	mat.color.setHex(0xecced4);
  	mat.transparent = true;
  	mat.opacity = 0.7;
  
  	// 核心增强点
  	mat.roughness = 1.0;
  	mat.flatShading = true;      // 方案1：开启面片感
	mat.wireframeLinewidth = 5; // 注意：在 WebGL2 环境下，线宽通常固定为 1
  
  	// 如果想在不反光的情况下增加线条感
  	// 可以考虑稍微加一点金属感来捕捉侧光
  	mat.metalness = 0.1;         
  
  	mat.depthWrite = false;
  	mesh.renderOrder = 20;
}
      // 4. 克隆系统 (保持原有逻辑)
      else if (name.includes("_Solo") || name.includes("_P_") || name.includes("_S_")) {
        mat.polygonOffset = true
        // ... (保持你提供的多边形偏移逻辑)
      }
    }
  })

  scene.add(model)
  clipParams.height.value = max.y
  clipParams.width.value = max.x
  clipParams.depth.value = max.z
  initUI(min, max)
})

// --- 5. UI 控制器 (Only swapped Z and Y labels) ---
function initUI(min: THREE.Vector3, max: THREE.Vector3) {
  const ui = document.createElement('div')
  ui.style.cssText = `
    position: absolute; top: 20px; right: 20px; 
    background: rgba(255, 255, 255, 0.9); padding: 15px; 
    border-radius: 12px; font-family: sans-serif; width: 250px;
    box-shadow: 0 4px 15px rgba(0,0,0,0.1);
    z-index: 1000;
  `
  
  ui.innerHTML = `
    <h3 style="margin:0 0 15px 0; font-size:14px; color:#333;">Section Analysis</h3>
    
    <div style="margin-bottom:10px;">
        <label style="font-size:12px; color:#666;">Z-Height (Cuts Skin)</label>
        <input id="iH" type="range" min="${min.y}" max="${max.y + 0.1}" step="0.01" value="${max.y + 0.1}" style="width:100%;">
    </div>
    
    <div style="margin-bottom:10px;">
        <label style="font-size:12px; color:#666;">X-Width</label>
        <input id="iW" type="range" min="${min.x}" max="${max.x + 0.1}" step="0.01" value="${max.x + 0.1}" style="width:100%;">
    </div>
    
    <div style="margin-bottom:10px;">
        <label style="font-size:12px; color:#666;">Y-Depth</label>
        <input id="iD" type="range" min="${min.z}" max="${max.z + 0.1}" step="0.01" value="${max.z + 0.1}" style="width:100%;">
    </div>
  `
  document.body.appendChild(ui)

  // Mapping remains connected to the original variable logic
  clipParams.height.value = max.y + 0.1
  clipParams.width.value = max.x + 0.1
  clipParams.depth.value = max.z + 0.1

  document.getElementById('iH')!.oninput = (e: any) => clipParams.height.value = parseFloat(e.target.value)
  document.getElementById('iW')!.oninput = (e: any) => clipParams.width.value = parseFloat(e.target.value)
  document.getElementById('iD')!.oninput = (e: any) => clipParams.depth.value = parseFloat(e.target.value)
}

// --- 6. 循环渲染 ---
const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true

function animate() {
  requestAnimationFrame(animate)
  controls.update()
  renderer.render(scene, camera)
}
animate()

window.onresize = () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
}
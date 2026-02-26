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
    logarithmicDepthBuffer: true,
    preserveDrawingBuffer: true // 必须开启以支持高清截图和录制
});
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.toneMapping = THREE.ACESFilmicToneMapping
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

// --- 3. 📸 导出与录制功能 ---
function takeHighResScreenshot() {
  const originalWidth = window.innerWidth;
  const originalHeight = window.innerHeight;

  // 临时提升分辨率到 4K (3840 x 2160)
  const targetWidth = 3840;
  const targetHeight = 2160;
  renderer.setSize(targetWidth, targetHeight);
  camera.aspect = targetWidth / targetHeight;
  camera.updateProjectionMatrix();

  renderer.render(scene, camera);
  const dataURL = renderer.domElement.toDataURL('image/png');
  
  const a = document.createElement('a');
  a.href = dataURL;
  a.download = `Screen_Shot_4K_${Date.now()}.png`;
  a.click();

  renderer.setSize(originalWidth, originalHeight);
  camera.aspect = originalWidth / originalHeight;
  camera.updateProjectionMatrix();
}

function recordHDVideo(min: THREE.Vector3, max: THREE.Vector3, direction: string, durationMs: number = 6000) {
  const originalWidth = window.innerWidth;
  const originalHeight = window.innerHeight;
  
  // 设置为 1080P 标准视频尺寸
  renderer.setSize(1920, 1080);
  camera.aspect = 1920 / 1080;
  camera.updateProjectionMatrix();

  const stream = renderer.domElement.captureStream(60); 
  const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
  const chunks: BlobPart[] = [];
  
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Recording_Clipping_${direction}_${Date.now()}.webm`;
      a.click();
      
      renderer.setSize(originalWidth, originalHeight);
      camera.aspect = originalWidth / originalHeight;
      camera.updateProjectionMatrix();
      alert("✅ Recording complete and downloaded!");
  };

  recorder.start();
  console.log(`🔴 Start recording (${direction})...`);

  // 动画参数配置
  let startValue = 0, endValue = 0;
  let paramToAnimate: { value: number };
  let uiElementId = '';

  // 每次录制前，先将所有裁切面复位到最大值（完全显示）
  clipParams.height.value = max.y + 0.1;
  clipParams.width.value = max.x + 0.1;
  clipParams.depth.value = max.z + 0.1;
  if (document.getElementById('iH')) (document.getElementById('iH') as HTMLInputElement).value = (max.y + 0.1).toString();
  if (document.getElementById('iW')) (document.getElementById('iW') as HTMLInputElement).value = (max.x + 0.1).toString();
  if (document.getElementById('iD')) (document.getElementById('iD') as HTMLInputElement).value = (max.z + 0.1).toString();

  switch (direction) {
    case 'z-down': // 沿着z轴从上到下 (Y轴从大到小)
      startValue = max.y + 0.1; endValue = min.y - 0.1;
      paramToAnimate = clipParams.height; uiElementId = 'iH';
      break;
    case 'z-up': // 沿着z轴从下到上 (Y轴从小到大，表现为慢慢浮现)
      startValue = min.y - 0.1; endValue = max.y + 0.1;
      paramToAnimate = clipParams.height; uiElementId = 'iH';
      break;
    case 'x-axis': // 沿着x轴
      startValue = max.x + 0.1; endValue = min.x - 0.1;
      paramToAnimate = clipParams.width; uiElementId = 'iW';
      break;
    case 'y-axis': // 沿着y轴 (Three.js 的 Z 轴)
      startValue = max.z + 0.1; endValue = min.z - 0.1;
      paramToAnimate = clipParams.depth; uiElementId = 'iD';
      break;
  }

  // 初始化起始位置
  paramToAnimate!.value = startValue;
  if (document.getElementById(uiElementId)) (document.getElementById(uiElementId) as HTMLInputElement).value = startValue.toString();

  const startTime = Date.now();
  const autoAnimateClip = () => {
      const elapsed = Date.now() - startTime;
      let progress = elapsed / durationMs;

      if (progress <= 1) {
          const smoothProgress = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
          paramToAnimate.value = startValue - (startValue - endValue) * smoothProgress;
          
          const uiSlider = document.getElementById(uiElementId) as HTMLInputElement;
          if (uiSlider) uiSlider.value = paramToAnimate.value.toString();

          requestAnimationFrame(autoAnimateClip);
      } else {
          recorder.stop();
          paramToAnimate.value = startValue; // 恢复原状
          if (document.getElementById(uiElementId)) (document.getElementById(uiElementId) as HTMLInputElement).value = startValue.toString();
      }
  };

  autoAnimateClip();
}

// --- 4. Shader 核心逻辑 ---
function injectShader(material: THREE.Material) {
  material.customProgramCacheKey = () => 'custom_clip_shader_v1';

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

// --- 5. 遍历与层级逻辑 ---
const loader = new GLTFLoader()
loader.load('20260225_skin_3D.glb', (gltf) => {
  const model = gltf.scene
  const box = new THREE.Box3().setFromObject(model)
  const min = box.min, max = box.max

  model.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh
      mesh.material = (mesh.material as THREE.Material).clone()
      const mat = mesh.material as THREE.MeshStandardMaterial
      
      mat.side = THREE.DoubleSide 
      injectShader(mat)
      
      const name = mesh.name 
      
      if (name.includes("Dermis")) {
        mat.color.setHex(0xe06666) 
        mat.roughness = 0.7        
        mesh.renderOrder = 1
      }
      else if (name.includes("Epidermis")) {
        mat.color.setHex(0xdc7979) 
        mesh.renderOrder = 2
      }
      else if (name.includes("_Solo") || name.includes("_P_") || name.includes("_S_")) {
        mat.polygonOffset = true
        mat.polygonOffsetFactor = 1;
        mat.polygonOffsetUnits = 1;
      }
    }
  })

  scene.add(model)
  clipParams.height.value = max.y
  clipParams.width.value = max.x
  clipParams.depth.value = max.z
  initUI(min, max)
})

// --- 6. UI 控制器 ---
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
    
    <hr style="border:0; border-top:1px solid #ddd; margin: 15px 0;">
    
    <button id="btn-photo" style="width:100%; padding:8px; margin-bottom:12px; background:#4CAF50; color:white; border:none; border-radius:6px; cursor:pointer; font-weight:bold;">📸 Screen Shot</button>
    
    <button id="btn-video" style="width:100%; padding:8px; margin-bottom:5px; background:#2196F3; color:white; border:none; border-radius:6px; cursor:pointer; font-weight:bold;">🎥 Recording Clipping</button>
    
    <select id="record-dir" style="width:100%; padding:6px; border-radius:4px; border:1px solid #ccc; font-size:12px; background:white; color:#333; outline:none;">
        <option value="z-down">Z-Axis: Top to Bottom (从上到下)</option>
        <option value="z-up">Z-Axis: Bottom to Top (从下到上)</option>
        <option value="x-axis">X-Axis: Right to Left (沿 X 轴)</option>
        <option value="y-axis">Y-Axis: Front to Back (沿 Y 轴)</option>
    </select>
  `
  document.body.appendChild(ui)

  clipParams.height.value = max.y + 0.1
  clipParams.width.value = max.x + 0.1
  clipParams.depth.value = max.z + 0.1

  const handleInput = (targetParam: { value: number }) => (e: Event) => {
    const input = e.target as HTMLInputElement;
    targetParam.value = parseFloat(input.value);
  };

  document.getElementById('iH')!.addEventListener('input', handleInput(clipParams.height));
  document.getElementById('iW')!.addEventListener('input', handleInput(clipParams.width));
  document.getElementById('iD')!.addEventListener('input', handleInput(clipParams.depth));

  document.getElementById('btn-photo')!.onclick = takeHighResScreenshot;
  document.getElementById('btn-video')!.onclick = () => {
    // 获取当前下拉菜单选中的方向
    const selectedDirection = (document.getElementById('record-dir') as HTMLSelectElement).value;
    recordHDVideo(min, max, selectedDirection, 6000); 
  };
}

// --- 7. 循环渲染 ---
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
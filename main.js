import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GUI } from 'lil-gui';

// --- 1. 初始化渲染器 (必须开启 stencil) ---
const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.localClippingEnabled = true; 
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x222222);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(6, 6, 6);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

// 光照
scene.add(new THREE.AmbientLight(0xffffff, 1.0));
const dirLight = new THREE.DirectionalLight(0xffffff, 2.0);
dirLight.position.set(5, 10, 7);
scene.add(dirLight);

// --- 2. 定义两个方向的裁剪平面 ---
// 平面 Y: 水平剖切
const clipPlaneY = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.5);
// 平面 X: 垂直剖切
const clipPlaneX = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0.5);

const allPlanes = [clipPlaneY, clipPlaneX];

// --- 3. 封盖材质工厂函数 ---
function createCapMaterial(color, currentPlane, otherPlanes) {
    return new THREE.MeshStandardMaterial({
        color: color,
        side: THREE.DoubleSide,
        clippingPlanes: otherPlanes, // 关键：封盖平面要被“另一个”平面剪掉
        stencilWrite: true,
        stencilRef: 0,
        stencilFunc: THREE.NotEqualStencilFunc,
        stencilFail: THREE.ReplaceStencilOp,
        stencilZFail: THREE.ReplaceStencilOp,
        stencilZPass: THREE.ReplaceStencilOp,
    });
}

// --- 4. 加载模型 ---
const loader = new GLTFLoader();
// 请确保模型在 public 文件夹下，且文件名正确
loader.load('/Skin_Clone_Model.glb', (gltf) => {
    const model = gltf.scene;
    
    model.traverse((child) => {
        if (child.isMesh) {
            // 物体材质逻辑
            child.material.clippingPlanes = allPlanes;
            child.material.clipShadows = true;
            child.material.stencilWrite = true;
            child.material.stencilRef = 1;
            child.material.stencilFunc = THREE.AlwaysStencilFunc;
            child.material.stencilFail = THREE.KeepStencilOp;
            child.material.stencilZFail = THREE.DecrementWrapStencilOp;
            child.material.stencilZPass = THREE.IncrementWrapStencilOp;
        }
    });
    scene.add(model);

    // --- 5. 创建两个方向的封盖平面 ---
    const geometry = new THREE.PlaneGeometry(20, 20);

    // Y轴方向的盖子 (颜色设为真皮色)
    const capMeshY = new THREE.Mesh(geometry, createCapMaterial(0x882222, clipPlaneY, [clipPlaneX]));
    capMeshY.onBeforeRender = () => {
        capMeshY.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), clipPlaneY.normal);
        capMeshY.position.copy(clipPlaneY.normal).multiplyScalar(-clipPlaneY.constant);
    };
    scene.add(capMeshY);

    // X轴方向的盖子 (颜色相同)
    const capMeshX = new THREE.Mesh(geometry, createCapMaterial(0x882222, clipPlaneX, [clipPlaneY]));
    capMeshX.onBeforeRender = () => {
        capMeshX.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), clipPlaneX.normal);
        capMeshX.position.copy(clipPlaneX.normal).multiplyScalar(-clipPlaneX.constant);
    };
    scene.add(capMeshX);

    // --- 6. GUI 控制 ---
    const gui = new GUI({ title: '组织剖切控制' });
    const params = {
        y_height: clipPlaneY.constant,
        x_width: clipPlaneX.constant
    };

    gui.add(params, 'y_height', -1, 1.5, 0.01).name('水平高度 (Y)').onChange(v => clipPlaneY.constant = v);
    gui.add(params, 'x_width', -3, 3, 0.01).name('垂直位置 (X)').onChange(v => clipPlaneX.constant = v);
    gui.open();

    animate();
});

// --- 7. "动画循环"
function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
}

// 窗口自适应
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});
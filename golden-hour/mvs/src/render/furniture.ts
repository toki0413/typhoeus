/**
 * 住宅家具资产：全部用倒角盒体 + 圆角部件搭出来，而不是裸露的 BoxGeometry。
 *
 * 画面“像不像真的”主要取决于三件事：边缘有没有倒角、家具有没有结构分层、
 * 家具脚底下有没有接触阴影。这个模块只负责几何与阴影贴片，材质由层世界传入，
 * 方便火场状态统一换色。
 */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { contactShadowTexture } from './textures';

export interface FurnitureMats {
  wood: THREE.Material;
  woodDark: THREE.Material;
  fabric: THREE.Material;
  fabricDark: THREE.Material;
  bedding: THREE.Material;
  metal: THREE.Material;
  ceramic: THREE.Material;
  dark: THREE.Material;
  accent: THREE.Material;
  glow: THREE.Material;
}

export function createFurnitureMaterials(): FurnitureMats {
  return {
    wood: new THREE.MeshStandardMaterial({ color: 0x6d4b31, roughness: 0.62, metalness: 0.02 }),
    woodDark: new THREE.MeshStandardMaterial({ color: 0x453022, roughness: 0.7, metalness: 0.02 }),
    fabric: new THREE.MeshStandardMaterial({ color: 0x8a7864, roughness: 0.96, metalness: 0 }),
    fabricDark: new THREE.MeshStandardMaterial({ color: 0x5d5044, roughness: 0.98, metalness: 0 }),
    bedding: new THREE.MeshStandardMaterial({ color: 0xb6b0a3, roughness: 0.94, metalness: 0 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x8d959c, roughness: 0.32, metalness: 0.82 }),
    ceramic: new THREE.MeshStandardMaterial({ color: 0xcfcabd, roughness: 0.32, metalness: 0.06 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x232a31, roughness: 0.55, metalness: 0.2 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xa8613c, roughness: 0.9, metalness: 0 }),
    glow: new THREE.MeshStandardMaterial({
      color: 0x241d14,
      emissive: 0xffd9a2,
      emissiveIntensity: 1.8,
      roughness: 0.6,
    }),
  };
}

/** 倒角盒体：半径自动收敛，避免窄板条上半径大于厚度。 */
export function roundedBox(
  w: number,
  h: number,
  d: number,
  radius = 0.03,
  segments = 2
): THREE.BufferGeometry {
  const limit = Math.min(w, h, d) / 2 - 0.0015;
  return new RoundedBoxGeometry(w, h, d, segments, Math.max(0.004, Math.min(radius, limit)));
}

function part(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cylinder(
  parent: THREE.Object3D,
  radius: number,
  height: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  segments = 10
): THREE.Mesh {
  return part(parent, new THREE.CylinderGeometry(radius, radius, height, segments), material, x, y, z);
}

/**
 * 家具脚下的软阴影贴片。没有它，倒角做得再好也像“浮在地上”。
 */
export function addContactShadow(
  parent: THREE.Object3D,
  width: number,
  depth: number,
  opacity = 0.5
): void {
  const texture = contactShadowTexture();
  if (!texture) return;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity,
    depthWrite: false,
    color: 0x000000,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.022;
  mesh.renderOrder = 2;
  mesh.userData.noCollide = true;
  parent.add(mesh);
}

/** 床头柜：抽屉带把手，比例对齐床沿。 */
export function createNightstand(mats: FurnitureMats): THREE.Group {
  const group = new THREE.Group();
  part(group, roundedBox(0.5, 0.46, 0.42, 0.02), mats.wood, 0, 0.27, 0);
  part(group, roundedBox(0.42, 0.14, 0.02, 0.008), mats.woodDark, 0, 0.4, 0.215);
  part(group, roundedBox(0.42, 0.14, 0.02, 0.008), mats.woodDark, 0, 0.22, 0.215);
  for (const y of [0.4, 0.22]) {
    cylinder(group, 0.009, 0.12, mats.metal, 0, y, 0.235, 8).rotation.z = Math.PI / 2;
  }
  for (const dx of [-1, 1]) {
    for (const dz of [-1, 1]) {
      cylinder(group, 0.016, 0.08, mats.woodDark, dx * 0.19, 0.04, dz * 0.15, 6);
    }
  }
  addContactShadow(group, 0.75, 0.65, 0.42);
  return group;
}

/** 茶几：台面、四腿、下层置物板。 */
export function createCoffeeTable(mats: FurnitureMats): THREE.Group {
  const group = new THREE.Group();
  part(group, roundedBox(1.1, 0.05, 0.62, 0.015), mats.wood, 0, 0.4, 0);
  part(group, roundedBox(0.94, 0.03, 0.5, 0.01), mats.woodDark, 0, 0.16, 0);
  for (const dx of [-1, 1]) {
    for (const dz of [-1, 1]) {
      cylinder(group, 0.02, 0.4, mats.woodDark, dx * 0.48, 0.2, dz * 0.25, 8);
    }
  }
  part(group, roundedBox(0.26, 0.05, 0.18, 0.01), mats.accent, -0.24, 0.45, 0);
  addContactShadow(group, 1.4, 0.9, 0.42);
  return group;
}

/** 电视柜 + 电视：给客厅一个“坐下来的理由”。 */
export function createTvStand(mats: FurnitureMats): THREE.Group {
  const group = new THREE.Group();
  part(group, roundedBox(1.5, 0.42, 0.4, 0.02), mats.woodDark, 0, 0.24, 0);
  part(group, roundedBox(1.4, 0.03, 0.34, 0.008), mats.wood, 0, 0.46, 0);

  const screen = part(group, roundedBox(1.16, 0.66, 0.05, 0.01), mats.dark, 0, 0.84, 0.02);
  screen.material = new THREE.MeshStandardMaterial({
    color: 0x0b0e12,
    roughness: 0.18,
    metalness: 0.4,
    emissive: 0x0d141c,
    emissiveIntensity: 0.6,
  });
  part(group, roundedBox(0.3, 0.05, 0.2, 0.01), mats.dark, 0, 0.5, 0);

  addContactShadow(group, 1.8, 0.75, 0.45);
  return group;
}

/** 冰箱：厨房里的体量参照物，也挡住空旷的墙角。 */
export function createFridge(mats: FurnitureMats): THREE.Group {
  const group = new THREE.Group();
  const body = part(group, roundedBox(0.66, 1.72, 0.68, 0.03), mats.ceramic, 0, 0.87, 0);
  body.material = new THREE.MeshStandardMaterial({ color: 0xb9bcbd, roughness: 0.35, metalness: 0.45 });
  part(group, roundedBox(0.6, 0.02, 0.6, 0.005), mats.dark, 0, 1.16, 0.04);
  for (const y of [1.4, 0.9]) {
    cylinder(group, 0.012, 0.34, mats.metal, 0.24, y, 0.36, 8);
  }
  addContactShadow(group, 0.95, 0.95, 0.45);
  return group;
}

/** 三人沙发：坐垫、靠垫、扶手、木脚分开做，轮廓有起伏。 */
export function createSofa(mats: FurnitureMats, width = 1.95): THREE.Group {
  const group = new THREE.Group();
  const seatY = 0.44;
  part(group, roundedBox(width - 0.1, 0.26, 0.82, 0.03), mats.woodDark, 0, 0.26, 0);

  for (const dx of [-1, 1]) {
    part(group, roundedBox(width / 2 - 0.28, 0.19, 0.78, 0.06), mats.fabric, dx * (width / 4 - 0.06), 0.5, 0.02);
  }
  part(group, roundedBox(width - 0.24, 0.62, 0.2, 0.06), mats.fabricDark, 0, 0.72, -0.32);
  for (const dx of [-1, 1]) {
    part(group, roundedBox(width / 2 - 0.32, 0.46, 0.16, 0.05), mats.fabric, dx * (width / 4 - 0.04), 0.7, -0.19);
    part(group, roundedBox(0.17, 0.58, 0.84, 0.06), mats.fabricDark, dx * (width / 2 - 0.1), 0.55, 0);
  }

  for (const dx of [-1, 1]) {
    for (const dz of [-1, 1]) {
      cylinder(group, 0.028, 0.12, mats.woodDark, dx * (width / 2 - 0.16), 0.06, dz * 0.3);
    }
  }

  const cushion = part(group, roundedBox(0.34, 0.34, 0.13, 0.06), mats.accent, -width / 2 + 0.45, 0.66, -0.02);
  cushion.rotation.z = 0.16;
  cushion.rotation.x = -0.22;

  addContactShadow(group, width + 0.35, 1.2, 0.52);
  return group;
}

/** 双人床：床架、床垫、被子、两只枕头、床头板。 */
export function createBed(mats: FurnitureMats): THREE.Group {
  const group = new THREE.Group();
  part(group, roundedBox(1.62, 0.26, 2.04, 0.03), mats.wood, 0, 0.2, 0);
  part(group, roundedBox(1.52, 0.24, 1.96, 0.08), mats.bedding, 0, 0.42, 0.02);
  part(group, roundedBox(1.56, 0.12, 1.32, 0.07), mats.fabric, 0, 0.54, 0.32);
  part(group, roundedBox(1.58, 0.05, 0.22, 0.02), mats.bedding, 0, 0.6, -0.28);

  for (const dx of [-1, 1]) {
    part(group, roundedBox(0.6, 0.14, 0.36, 0.07), mats.bedding, dx * 0.36, 0.57, -0.66);
  }
  part(group, roundedBox(1.7, 0.92, 0.09, 0.03), mats.woodDark, 0, 0.74, -1.02);

  for (const dx of [-1, 1]) {
    for (const dz of [-1, 1]) {
      cylinder(group, 0.03, 0.14, mats.woodDark, dx * 0.72, 0.07, dz * 0.92, 8);
    }
  }

  addContactShadow(group, 2.05, 2.5, 0.5);
  return group;
}

/** 衣柜：门板、把手、顶冠、踢脚板分件，远看就知道是柜子。 */
export function createWardrobe(mats: FurnitureMats, width = 1.12): THREE.Group {
  const group = new THREE.Group();
  part(group, roundedBox(width, 1.92, 0.55, 0.02), mats.wood, 0, 1.0, 0);
  part(group, roundedBox(width - 0.08, 0.08, 0.48, 0.02), mats.woodDark, 0, 0.05, 0);
  part(group, roundedBox(width + 0.04, 0.05, 0.58, 0.015), mats.woodDark, 0, 1.98, 0);

  for (const dx of [-1, 1]) {
    part(group, roundedBox(width / 2 - 0.05, 1.7, 0.03, 0.012), mats.woodDark, dx * (width / 4), 1.05, 0.285);
    cylinder(group, 0.012, 0.2, mats.metal, dx * 0.075, 1.02, 0.315, 8);
  }

  addContactShadow(group, width + 0.3, 0.95, 0.5);
  return group;
}

/** 书桌：台面、四条腿、挡板、抽屉。 */
export function createDesk(mats: FurnitureMats): THREE.Group {
  const group = new THREE.Group();
  part(group, roundedBox(1.42, 0.05, 0.7, 0.015), mats.wood, 0, 0.75, 0);
  for (const dx of [-1, 1]) {
    for (const dz of [-1, 1]) {
      cylinder(group, 0.024, 0.74, mats.woodDark, dx * 0.64, 0.37, dz * 0.29, 8);
    }
  }
  part(group, roundedBox(1.24, 0.12, 0.03, 0.01), mats.woodDark, 0, 0.66, -0.3);
  part(group, roundedBox(0.44, 0.2, 0.62, 0.02), mats.woodDark, 0.42, 0.6, 0);
  cylinder(group, 0.012, 0.16, mats.metal, 0.42, 0.6, 0.32, 8).rotation.z = Math.PI / 2;

  addContactShadow(group, 1.8, 1.05, 0.42);
  return group;
}

/** 椅子：坐面、靠背、四腿。 */
export function createChair(mats: FurnitureMats): THREE.Group {
  const group = new THREE.Group();
  part(group, roundedBox(0.46, 0.07, 0.46, 0.02), mats.fabricDark, 0, 0.45, 0);
  part(group, roundedBox(0.44, 0.5, 0.06, 0.02), mats.wood, 0, 0.71, -0.2);
  for (const dx of [-1, 1]) {
    for (const dz of [-1, 1]) {
      cylinder(group, 0.017, 0.45, mats.woodDark, dx * 0.19, 0.22, dz * 0.19, 8);
    }
  }
  addContactShadow(group, 0.75, 0.75, 0.45);
  return group;
}

/** 厨房操作台：柜体、三扇柜门、台面、水槽、龙头、灶台。 */
export function createKitchenCounter(mats: FurnitureMats, width = 2.4): THREE.Group {
  const group = new THREE.Group();
  part(group, roundedBox(width, 0.8, 0.58, 0.015), mats.ceramic, 0, 0.4, 0);
  part(group, roundedBox(width - 0.06, 0.06, 0.5, 0.02), mats.dark, 0, 0.04, 0);
  part(group, roundedBox(width + 0.06, 0.05, 0.63, 0.012), mats.dark, 0, 0.83, 0);

  for (const dx of [-0.78, 0, 0.78]) {
    part(group, roundedBox(0.72, 0.64, 0.02, 0.008), mats.ceramic, dx, 0.44, 0.295);
    cylinder(group, 0.011, 0.18, mats.metal, dx + 0.26, 0.62, 0.315, 8).rotation.z = Math.PI / 2;
  }

  part(group, roundedBox(0.56, 0.02, 0.4, 0.008), mats.metal, -0.55, 0.856, 0.02);
  cylinder(group, 0.016, 0.26, mats.metal, -0.55, 0.98, -0.16, 8);
  const spout = cylinder(group, 0.014, 0.24, mats.metal, -0.55, 1.1, -0.05, 8);
  spout.rotation.x = Math.PI / 2;

  part(group, roundedBox(0.72, 0.014, 0.42, 0.006), mats.dark, 0.68, 0.862, 0.02);
  for (const dx of [0.55, 0.81]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 6, 18), mats.metal);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(dx, 0.872, 0.02);
    group.add(ring);
  }

  addContactShadow(group, width + 0.3, 0.95, 0.45);
  return group;
}

/** 鞋架：能放鞋，也能放“生活痕迹”。 */
export function createShoeRack(mats: FurnitureMats): THREE.Group {
  const group = new THREE.Group();
  for (const dx of [-1, 1]) {
    for (const dz of [-1, 1]) {
      cylinder(group, 0.014, 0.9, mats.woodDark, dx * 0.35, 0.45, dz * 0.13, 8);
    }
  }
  for (const y of [0.14, 0.4, 0.66]) {
    part(group, roundedBox(0.76, 0.035, 0.3, 0.012), mats.wood, 0, y, 0);
  }

  const shoeColors = [mats.dark, mats.fabricDark, mats.woodDark, mats.accent];
  let index = 0;
  for (const y of [0.18, 0.44]) {
    for (const dx of [-0.2, 0, 0.2]) {
      part(
        group,
        roundedBox(0.16, 0.09, 0.24, 0.03),
        shoeColors[index % shoeColors.length],
        dx,
        y,
        0.01 + (index % 2) * 0.02
      );
      index += 1;
    }
  }

  addContactShadow(group, 1.05, 0.6, 0.4);
  return group;
}

/** 书柜：隔板 + 书脊，让画面里有“被住过”的信息量。 */
export function createBookshelf(mats: FurnitureMats): THREE.Group {
  const group = new THREE.Group();
  part(group, roundedBox(0.92, 1.55, 0.32, 0.015), mats.woodDark, 0, 0.78, 0);
  part(group, roundedBox(0.84, 1.42, 0.28, 0.01), mats.dark, 0, 0.78, 0.03);

  const bookColors = [0x8c3f32, 0x3f5c73, 0x6a6a4a, 0x7a5a3a, 0x54445f, 0x8a7a55];
  let seed = 17;
  const next = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };

  for (const shelfY of [0.28, 0.58, 0.88, 1.18]) {
    part(group, roundedBox(0.86, 0.03, 0.3, 0.008), mats.wood, 0, shelfY, 0.01);
    let x = -0.38;
    while (x < 0.34) {
      const width = 0.035 + next() * 0.03;
      const height = 0.19 + next() * 0.1;
      if (x + width > 0.38) break;
      const material = new THREE.MeshStandardMaterial({
        color: bookColors[Math.floor(next() * bookColors.length)],
        roughness: 0.9,
      });
      part(group, roundedBox(width, height, 0.2, 0.006), material, x + width / 2, shelfY + height / 2 + 0.02, 0.02);
      x += width + 0.004;
    }
  }

  addContactShadow(group, 1.2, 0.6, 0.45);
  return group;
}

/** 油桶：旧楼道杂物，兼作 202 房间的障碍物。 */
export function createDrum(mats: FurnitureMats): THREE.Group {
  const group = new THREE.Group();
  const body = part(group, new THREE.CylinderGeometry(0.26, 0.26, 0.62, 18), mats.accent, 0, 0.31, 0);
  body.material = new THREE.MeshStandardMaterial({ color: 0x3f4d3c, roughness: 0.55, metalness: 0.45 });
  for (const y of [0.18, 0.44]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.262, 0.012, 6, 20), mats.metal);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, y, 0);
    group.add(ring);
  }
  addContactShadow(group, 0.8, 0.8, 0.5);
  return group;
}

/** 地毯：打断地砖的重复网格，让房间有“铺过”的层次。 */
export function createRug(mats: FurnitureMats, width = 2.4, depth = 1.7): THREE.Group {
  const group = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshStandardMaterial({ color: 0x6a4a44, roughness: 1, metalness: 0 })
  );
  base.rotation.x = -Math.PI / 2;
  base.position.y = 0.016;
  base.receiveShadow = true;
  group.add(base);

  const inner = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 0.82, depth * 0.78),
    new THREE.MeshStandardMaterial({ color: 0x7d5b52, roughness: 1 })
  );
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.017;
  inner.receiveShadow = true;
  group.add(inner);
  return group;
}

/** 室内绿植：墙角有植物，房间立刻从“样板间”变成“有人住”。 */
export function createPlant(mats: FurnitureMats): THREE.Group {
  const group = new THREE.Group();
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.13, 0.24, 16),
    new THREE.MeshStandardMaterial({ color: 0x8a5a44, roughness: 0.85 })
  );
  pot.position.y = 0.12;
  pot.castShadow = true;
  pot.receiveShadow = true;
  group.add(pot);

  const soil = new THREE.Mesh(
    new THREE.CircleGeometry(0.155, 16),
    new THREE.MeshStandardMaterial({ color: 0x2a2118, roughness: 1 })
  );
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 0.245;
  group.add(soil);

  const leafMaterial = new THREE.MeshStandardMaterial({ color: 0x3c6b46, roughness: 0.8 });
  for (let i = 0; i < 7; i += 1) {
    const angle = (i / 7) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.34 + (i % 2) * 0.1, 8), leafMaterial);
    leaf.position.set(Math.cos(angle) * 0.09, 0.44 + (i % 3) * 0.05, Math.sin(angle) * 0.09);
    leaf.rotation.z = Math.cos(angle) * 0.42;
    leaf.rotation.x = Math.sin(angle) * -0.42;
    leaf.castShadow = true;
    group.add(leaf);
  }

  addContactShadow(group, 0.55, 0.55, 0.42);
  return group;
}

/** 吸顶灯：只有灯罩和发光片，不产生真实光源，负责解释顶光从哪来。 */
export function createCeilingLamp(mats: FurnitureMats): THREE.Group {
  const group = new THREE.Group();
  cylinder(group, 0.01, 0.24, mats.dark, 0, 2.62, 0, 8);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.15, 24, 1, true), mats.ceramic);
  shade.position.set(0, 2.52, 0);
  shade.castShadow = false;
  group.add(shade);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.19, 24), mats.glow);
  disc.rotation.x = Math.PI / 2;
  disc.position.set(0, 2.46, 0);
  group.add(disc);
  return group;
}

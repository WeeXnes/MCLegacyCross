import React, { useEffect, useRef, useState } from 'react';
import {
  AuthAccount,
  MinecraftCapeInfo,
  MinecraftProfileDetails,
  SavedLocalSkin,
} from '../../shared/types';

interface SkinEditorViewProps {
  activeAccount: AuthAccount;
  savedSkins: SavedLocalSkin[];
  onUpdateSavedSkins: (skins: SavedLocalSkin[]) => void;
  onOpenAccountModal: () => void;
}

type ToolType = 'pencil' | 'eraser' | 'eyedropper' | 'fill' | 'noise';

interface RegionZone {
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const SKIN_REGIONS: RegionZone[] = [
  { label: 'Head (Base)', x: 0, y: 0, w: 32, h: 16 },
  { label: 'Hat (Overlay)', x: 32, y: 0, w: 32, h: 16 },
  { label: 'Right Leg', x: 0, y: 16, w: 16, h: 16 },
  { label: 'Torso (Body)', x: 16, y: 16, w: 24, h: 16 },
  { label: 'Right Arm', x: 40, y: 16, w: 16, h: 16 },
  { label: 'Right Leg2', x: 0, y: 32, w: 16, h: 16 },
  { label: 'Jacket', x: 16, y: 32, w: 24, h: 16 },
  { label: 'Right Sleeve', x: 40, y: 32, w: 16, h: 16 },
  { label: 'Left Leg2', x: 0, y: 48, w: 16, h: 16 },
  { label: 'Left Leg', x: 16, y: 48, w: 16, h: 16 },
  { label: 'Left Arm', x: 32, y: 48, w: 16, h: 16 },
  { label: 'Left Sleeve', x: 48, y: 48, w: 16, h: 16 },
];

const CLASSIC_PALETTE = [
  '#4b3425',
  '#bd8e72',
  '#a17257',
  '#39281d',
  '#ffffff',
  '#4b3b7b',
  '#00acac',
  '#008b8b',
  '#414189',
  '#32326e',
  '#646464',
  '#3c3c3c',
  '#c92a2a',
  '#2b8a3e',
  '#f08c00',
  '#111111',
];

function generateDefaultSteveSkinCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);

  const fillRect = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string
  ) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };

  // Head base (8,0,16,8 top/bottom + 0,8,32,8 sides)
  fillRect(8, 0, 8, 8, '#4b3425'); // Top hair
  fillRect(16, 0, 8, 8, '#a17257'); // Bottom neck
  fillRect(0, 8, 8, 8, '#bd8e72'); // Right head
  fillRect(8, 8, 8, 8, '#bd8e72'); // Front face
  fillRect(16, 8, 8, 8, '#bd8e72'); // Left head
  fillRect(24, 8, 8, 8, '#4b3425'); // Back hair

  // Hair fringe on front/sides
  fillRect(8, 8, 8, 2, '#4b3425');
  fillRect(8, 10, 1, 1, '#4b3425');
  fillRect(15, 10, 1, 1, '#4b3425');
  fillRect(0, 8, 8, 2, '#4b3425');
  fillRect(16, 8, 8, 2, '#4b3425');

  // Eyes
  fillRect(9, 12, 1, 1, '#ffffff');
  fillRect(10, 12, 1, 1, '#4b3b7b');
  fillRect(13, 12, 1, 1, '#4b3b7b');
  fillRect(14, 12, 1, 1, '#ffffff');

  // Nose & Mouth/Beard
  fillRect(11, 13, 2, 1, '#9c684c');
  fillRect(10, 14, 4, 1, '#6f4530');

  // Torso (16, 16) -> top(20,16,8,4), bottom(28,16,8,4), sides(16,20,24,12)
  fillRect(20, 16, 8, 4, '#00acac');
  fillRect(28, 16, 8, 4, '#008b8b');
  fillRect(16, 20, 24, 12, '#00acac');
  fillRect(22, 20, 4, 2, '#bd8e72'); // Neck V

  // Right Arm (40, 16)
  fillRect(44, 16, 4, 4, '#00acac');
  fillRect(48, 16, 4, 4, '#a17257');
  fillRect(40, 20, 16, 4, '#00acac'); // Sleeve
  fillRect(40, 24, 16, 8, '#bd8e72'); // Forearm

  // Left Arm (32, 48)
  fillRect(36, 48, 4, 4, '#00acac');
  fillRect(40, 48, 4, 4, '#a17257');
  fillRect(32, 52, 16, 4, '#00acac');
  fillRect(32, 56, 16, 8, '#bd8e72');

  // Right Leg (0, 16)
  fillRect(4, 16, 4, 4, '#414189');
  fillRect(8, 16, 4, 4, '#3c3c3c');
  fillRect(0, 20, 16, 10, '#414189');
  fillRect(0, 30, 16, 2, '#646464'); // Shoes

  // Left Leg (16, 48)
  fillRect(20, 48, 4, 4, '#414189');
  fillRect(24, 48, 4, 4, '#3c3c3c');
  fillRect(16, 52, 16, 10, '#414189');
  fillRect(16, 62, 16, 2, '#646464');

  return c;
}

interface BoxFace {
  verts: [number, number, number][];
  u: number;
  v: number;
  uw: number;
  vh: number;
  shade: number;
}

function createCharacterBoxFaces(
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  u0: number,
  v0: number,
  tw: number,
  th: number,
  td: number,
  inflate = 0
): BoxFace[] {
  const hw = w / 2 + inflate;
  const hh = h / 2 + inflate;
  const hd = d / 2 + inflate;

  const x0 = cx - hw;
  const x1 = cx + hw;
  const y0 = cy - hh; // bottom
  const y1 = cy + hh; // top
  const z0 = cz - hd; // back
  const z1 = cz + hd; // front

  return [
    // Front (+Z)
    {
      verts: [
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y0, z1],
        [x0, y0, z1],
      ],
      u: u0 + td,
      v: v0 + td,
      uw: tw,
      vh: th,
      shade: 1.0,
    },
    // Back (-Z)
    {
      verts: [
        [x1, y1, z0],
        [x0, y1, z0],
        [x0, y0, z0],
        [x1, y0, z0],
      ],
      u: u0 + td + tw + td,
      v: v0 + td,
      uw: tw,
      vh: th,
      shade: 0.72,
    },
    // Right Side (-X, character's right)
    {
      verts: [
        [x0, y1, z0],
        [x0, y1, z1],
        [x0, y0, z1],
        [x0, y0, z0],
      ],
      u: u0,
      v: v0 + td,
      uw: td,
      vh: th,
      shade: 0.84,
    },
    // Left Side (+X, character's left)
    {
      verts: [
        [x1, y1, z1],
        [x1, y1, z0],
        [x1, y0, z0],
        [x1, y0, z1],
      ],
      u: u0 + td + tw,
      v: v0 + td,
      uw: td,
      vh: th,
      shade: 0.88,
    },
    // Top (+Y)
    {
      verts: [
        [x0, y1, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
      u: u0 + td,
      v: v0,
      uw: tw,
      vh: td,
      shade: 1.08,
    },
    // Bottom (-Y)
    {
      verts: [
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y0, z0],
        [x0, y0, z0],
      ],
      u: u0 + td + tw,
      v: v0,
      uw: tw,
      vh: td,
      shade: 0.62,
    },
  ];
}

export const SkinEditorView: React.FC<SkinEditorViewProps> = ({
  activeAccount,
  savedSkins,
  onUpdateSavedSkins,
  onOpenAccountModal,
}) => {
  const skinBufferRef = useRef<HTMLCanvasElement | null>(null);
  const capeImageRef = useRef<HTMLImageElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const paintCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [variant, setVariant] = useState<'CLASSIC' | 'SLIM'>('CLASSIC');
  const [showOverlay, setShowOverlay] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [tool, setTool] = useState<ToolType>('pencil');
  const [color, setColor] = useState('#00acac');
  const [mirrorX, setMirrorX] = useState(false);

  // 3D rotation
  const [yaw, setYaw] = useState(0.45);
  const [pitch, setPitch] = useState(0.22);
  const isDragging3DRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0, yaw: 0, pitch: 0 });
  const isPaintingRef = useRef(false);
  const undoStackRef = useRef<ImageData[]>([]);
  const [canUndo, setCanUndo] = useState(false);

  // Official Mojang Profile & Capes
  const [mcProfile, setMcProfile] = useState<MinecraftProfileDetails | null>(
    null
  );
  const [activeCapeId, setActiveCapeId] = useState<string | null>(null);
  const [capeTextures, setCapeTextures] = useState<Record<string, string>>({});
  const [statusMessage, setStatusMessage] = useState<string>(
    'Ready — Paint on the 64×64 texture or rotate the 3D preview.'
  );
  const [isError, setIsError] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  // Lookup / Save inputs
  const [lookupUsername, setLookupUsername] = useState('');
  const [presetName, setPresetName] = useState('Custom Skin');

  // Initialize offscreen 64x64 skin buffer
  useEffect(() => {
    if (!skinBufferRef.current) {
      skinBufferRef.current = generateDefaultSteveSkinCanvas();
      renderPaintCanvas();
      render3DPreview();
    }
  }, []);

  // Re-render when state toggles
  useEffect(() => {
    renderPaintCanvas();
    render3DPreview();
  }, [variant, showOverlay, showGrid, yaw, pitch, activeCapeId]);

  // Auto-load active Microsoft account's official skin & capes
  useEffect(() => {
    if (activeAccount.type === 'microsoft' && window.mclegacy) {
      refreshOfficialProfile(false);
    } else {
      setMcProfile(null);
      setActiveCapeId(null);
      capeImageRef.current = null;
      render3DPreview();
    }
  }, [activeAccount.id, activeAccount.type]);

  const setStatus = (msg: string, error = false) => {
    setStatusMessage(msg);
    setIsError(error);
  };

  const cleanError = (err: any): string => {
    const raw = String(err?.message || err || 'Operation failed');
    return raw.replace(/^Error invoking remote method '[^']+': Error:\s*/i, '');
  };

  const loadSkinFromDataUrl = (
    dataUrl: string,
    newVariant?: 'CLASSIC' | 'SLIM'
  ) => {
    const img = new Image();
    img.onload = () => {
      if (!skinBufferRef.current) {
        skinBufferRef.current = document.createElement('canvas');
        skinBufferRef.current.width = 64;
        skinBufferRef.current.height = 64;
      }
      const ctx = skinBufferRef.current.getContext('2d')!;
      pushUndoState();
      ctx.clearRect(0, 0, 64, 64);

      if (img.height === 32 && img.width === 64) {
        // Convert legacy 64x32 skin to modern 64x64 layout by mirroring right leg/arm to left leg/arm
        ctx.drawImage(img, 0, 0);
        // Copy right leg (0,16,16,16) -> left leg (16,48,16,16)
        ctx.drawImage(img, 0, 16, 16, 16, 16, 48, 16, 16);
        // Copy right arm (40,16,16,16) -> left arm (32,48,16,16)
        ctx.drawImage(img, 40, 16, 16, 16, 32, 48, 16, 16);
      } else {
        ctx.drawImage(img, 0, 0, 64, 64);
      }

      if (newVariant) setVariant(newVariant);
      renderPaintCanvas();
      render3DPreview();
    };
    img.src = dataUrl;
  };

  const refreshOfficialProfile = async (verbose = true) => {
    if (!window.mclegacy) return;
    if (activeAccount.type !== 'microsoft') {
      if (verbose) {
        setStatus(
          'Switch to a Microsoft account to fetch official Mojang skin & capes.',
          true
        );
      }
      return;
    }

    setIsBusy(true);
    if (verbose) setStatus('Loading skin & capes from Mojang Services...');
    try {
      const prof = await window.mclegacy.fetchMinecraftProfile();
      setMcProfile(prof);

      const activeSkin =
        prof.skins.find((s) => s.state === 'ACTIVE') || prof.skins[0];
      if (activeSkin?.url) {
        const skinDataUrl = await window.mclegacy.fetchRemoteImageAsDataUrl(
          activeSkin.url
        );
        loadSkinFromDataUrl(
          skinDataUrl,
          activeSkin.variant === 'SLIM' ? 'SLIM' : 'CLASSIC'
        );
      }

      // Load cape textures
      const capeMap: Record<string, string> = {};
      let equippedCape: MinecraftCapeInfo | undefined;
      for (const cape of prof.capes) {
        if (cape.state === 'ACTIVE') {
          equippedCape = cape;
        }
        try {
          capeMap[cape.id] = await window.mclegacy.fetchRemoteImageAsDataUrl(
            cape.url
          );
        } catch {
          // ignore
        }
      }
      setCapeTextures(capeMap);

      if (equippedCape && capeMap[equippedCape.id]) {
        setActiveCapeId(equippedCape.id);
        loadCapeImage(capeMap[equippedCape.id]);
      } else {
        setActiveCapeId(null);
        capeImageRef.current = null;
        render3DPreview();
      }

      if (verbose) {
        setStatus(
          `Loaded official profile for ${prof.name} (${prof.capes.length} cape${
            prof.capes.length === 1 ? '' : 's'
          } unlocked).`
        );
      }
    } catch (err) {
      if (verbose) setStatus(cleanError(err), true);
    } finally {
      setIsBusy(false);
    }
  };

  const loadCapeImage = (dataUrl: string | null) => {
    if (!dataUrl) {
      capeImageRef.current = null;
      render3DPreview();
      return;
    }
    const img = new Image();
    img.onload = () => {
      capeImageRef.current = img;
      render3DPreview();
    };
    img.src = dataUrl;
  };

  const pushUndoState = () => {
    if (!skinBufferRef.current) return;
    const ctx = skinBufferRef.current.getContext('2d')!;
    const snap = ctx.getImageData(0, 0, 64, 64);
    undoStackRef.current.push(snap);
    if (undoStackRef.current.length > 25) {
      undoStackRef.current.shift();
    }
    setCanUndo(undoStackRef.current.length > 0);
  };

  const handleUndo = () => {
    if (!skinBufferRef.current || undoStackRef.current.length === 0) return;
    const prev = undoStackRef.current.pop()!;
    const ctx = skinBufferRef.current.getContext('2d')!;
    ctx.putImageData(prev, 0, 0);
    setCanUndo(undoStackRef.current.length > 0);
    renderPaintCanvas();
    render3DPreview();
  };

  const renderPaintCanvas = () => {
    const canvas = paintCanvasRef.current;
    const buf = skinBufferRef.current;
    if (!canvas || !buf) return;

    const ctx = canvas.getContext('2d')!;
    const scale = 4; // 64 * 4 = 256px
    ctx.clearRect(0, 0, 256, 256);

    // Checkerboard transparency background
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#dcdcdc' : '#efefef';
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }

    // Draw 64x64 skin nearest-neighbor
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buf, 0, 0, 256, 256);

    // Optional pixel grid and anatomical region outlines
    if (showGrid) {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 64; i += 4) {
        ctx.beginPath();
        ctx.moveTo(i * scale + 0.5, 0);
        ctx.lineTo(i * scale + 0.5, 256);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, i * scale + 0.5);
        ctx.lineTo(256, i * scale + 0.5);
        ctx.stroke();
      }

      // Region boundary boxes
      ctx.strokeStyle = 'rgba(30, 80, 160, 0.48)';
      for (const r of SKIN_REGIONS) {
        ctx.strokeRect(
          r.x * scale + 0.5,
          r.y * scale + 0.5,
          r.w * scale - 1,
          r.h * scale - 1
        );
      }
    }
  };

  const render3DPreview = () => {
    const canvas = previewCanvasRef.current;
    const skinBuf = skinBufferRef.current;
    if (!canvas || !skinBuf) return;

    const ctx = canvas.getContext('2d')!;
    const W = canvas.width;
    const H = canvas.height;

    // Classic dark stone gradient backdrop
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#222222');
    grad.addColorStop(1, '#141414');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle floor grid shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(W / 2, H - 24, 42, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    const skinCtx = skinBuf.getContext('2d')!;
    const skinData = skinCtx.getImageData(0, 0, 64, 64).data;

    let capeData: Uint8ClampedArray | null = null;
    let capeW = 64;
    let capeH = 32;
    if (capeImageRef.current) {
      const cTmp = document.createElement('canvas');
      capeW = capeImageRef.current.width || 64;
      capeH = capeImageRef.current.height || 32;
      cTmp.width = capeW;
      cTmp.height = capeH;
      const cCtx = cTmp.getContext('2d')!;
      cCtx.drawImage(capeImageRef.current, 0, 0);
      capeData = cCtx.getImageData(0, 0, capeW, capeH).data;
    }

    const armW = variant === 'SLIM' ? 3 : 4;
    const rightArmX = -(4 + armW / 2);
    const leftArmX = 4 + armW / 2;

    interface TexturedFace extends BoxFace {
      isCape?: boolean;
      isOverlay?: boolean;
    }

    const allFaces: TexturedFace[] = [
      // Head (0, 0)
      ...createCharacterBoxFaces(0, 10, 0, 8, 8, 8, 0, 0, 8, 8, 8),
      // Torso (16, 16)
      ...createCharacterBoxFaces(0, 0, 0, 8, 12, 4, 16, 16, 8, 12, 4),
      // Right Arm (40, 16)
      ...createCharacterBoxFaces(
        rightArmX,
        0,
        0,
        armW,
        12,
        4,
        40,
        16,
        armW,
        12,
        4
      ),
      // Left Arm (32, 48)
      ...createCharacterBoxFaces(
        leftArmX,
        0,
        0,
        armW,
        12,
        4,
        32,
        48,
        armW,
        12,
        4
      ),
      // Right Leg (0, 16)
      ...createCharacterBoxFaces(-2, -12, 0, 4, 12, 4, 0, 16, 4, 12, 4),
      // Left Leg (16, 48)
      ...createCharacterBoxFaces(2, -12, 0, 4, 12, 4, 16, 48, 4, 12, 4),
    ];

    if (showOverlay) {
      allFaces.push(
        ...createCharacterBoxFaces(0, 10, 0, 8, 8, 8, 32, 0, 8, 8, 8, 0.45).map(
          (f) => ({ ...f, isOverlay: true })
        ),
        ...createCharacterBoxFaces(
          0,
          0,
          0,
          8,
          12,
          4,
          16,
          32,
          8,
          12,
          4,
          0.35
        ).map((f) => ({ ...f, isOverlay: true })),
        ...createCharacterBoxFaces(
          rightArmX,
          0,
          0,
          armW,
          12,
          4,
          40,
          32,
          armW,
          12,
          4,
          0.35
        ).map((f) => ({ ...f, isOverlay: true })),
        ...createCharacterBoxFaces(
          leftArmX,
          0,
          0,
          armW,
          12,
          4,
          48,
          48,
          armW,
          12,
          4,
          0.35
        ).map((f) => ({ ...f, isOverlay: true })),
        ...createCharacterBoxFaces(
          -2,
          -12,
          0,
          4,
          12,
          4,
          0,
          32,
          4,
          12,
          4,
          0.35
        ).map((f) => ({ ...f, isOverlay: true })),
        ...createCharacterBoxFaces(
          2,
          -12,
          0,
          4,
          12,
          4,
          0,
          48,
          4,
          12,
          4,
          0.35
        ).map((f) => ({ ...f, isOverlay: true }))
      );
    }

    // Add Cape on back (-Z) if equipped
    if (capeData) {
      const capeFaces = createCharacterBoxFaces(
        0,
        -2.2,
        -2.8,
        10,
        16,
        1,
        0,
        0,
        10,
        16,
        1
      ).map((f) => ({ ...f, isCape: true }));
      allFaces.push(...capeFaces);
    }

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const project = (pt: [number, number, number]): [number, number, number] => {
      const [x, y, z] = pt;
      // Rotate around Y
      const rx = x * cosY + z * sinY;
      const rz = -x * sinY + z * cosY;
      // Rotate around X
      const ry = y * cosP - rz * sinP;
      const rz2 = y * sinP + rz * cosP;

      const scale = 6.2;
      const sx = W / 2 + rx * scale;
      const sy = H / 2 - ry * scale + 8;
      return [sx, sy, rz2];
    };

    // Subdivide each face into 1x1 texel quads and painter-sort by Z depth
    interface RenderQuad {
      pts: [number, number][];
      z: number;
      color: string;
    }

    const quads: RenderQuad[] = [];
    const lerp3 = (
      a: [number, number, number],
      b: [number, number, number],
      t: number
    ): [number, number, number] => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];

    for (const face of allFaces) {
      const [v0, v1, v2, v3] = face.verts;
      // Backface culling (except overlay/cape which can be seen from inside)
      const p0 = project(v0);
      const p1 = project(v1);
      const p2 = project(v2);
      const cross =
        (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
      if (cross <= 0 && !face.isOverlay && !face.isCape) {
        continue;
      }

      const uw = Math.max(1, Math.round(face.uw));
      const vh = Math.max(1, Math.round(face.vh));

      for (let ty = 0; ty < vh; ty++) {
        const ty0 = ty / vh;
        const ty1 = (ty + 1) / vh;
        const left0 = lerp3(v0, v3, ty0);
        const right0 = lerp3(v1, v2, ty0);
        const left1 = lerp3(v0, v3, ty1);
        const right1 = lerp3(v1, v2, ty1);

        for (let tx = 0; tx < uw; tx++) {
          let texX = Math.floor(face.u + tx);
          let texY = Math.floor(face.v + ty);

          let r = 0;
          let g = 0;
          let b = 0;
          let a = 0;

          if (face.isCape && capeData) {
            const scaleFactor = Math.max(1, Math.floor(capeW / 64));
            const cx = Math.min(capeW - 1, texX * scaleFactor);
            const cy = Math.min(capeH - 1, texY * scaleFactor);
            const idx = (cy * capeW + cx) * 4;
            r = capeData[idx];
            g = capeData[idx + 1];
            b = capeData[idx + 2];
            a = capeData[idx + 3];
          } else {
            texX = Math.max(0, Math.min(63, texX));
            texY = Math.max(0, Math.min(63, texY));
            const idx = (texY * 64 + texX) * 4;
            r = skinData[idx];
            g = skinData[idx + 1];
            b = skinData[idx + 2];
            a = skinData[idx + 3];
          }

          if (a < 20) continue;

          const tx0 = tx / uw;
          const tx1 = (tx + 1) / uw;

          const q0 = project(lerp3(left0, right0, tx0));
          const q1 = project(lerp3(left0, right0, tx1));
          const q2 = project(lerp3(left1, right1, tx1));
          const q3 = project(lerp3(left1, right1, tx0));

          const avgZ = (q0[2] + q1[2] + q2[2] + q3[2]) * 0.25;
          const sr = Math.min(255, Math.round(r * face.shade));
          const sg = Math.min(255, Math.round(g * face.shade));
          const sb = Math.min(255, Math.round(b * face.shade));

          quads.push({
            pts: [
              [q0[0], q0[1]],
              [q1[0], q1[1]],
              [q2[0], q2[1]],
              [q3[0], q3[1]],
            ],
            z: avgZ + (face.isOverlay ? 0.08 : 0),
            color: `rgba(${sr},${sg},${sb},${(a / 255).toFixed(2)})`,
          });
        }
      }
    }

    quads.sort((a, b) => a.z - b.z);

    for (const q of quads) {
      ctx.fillStyle = q.color;
      ctx.strokeStyle = q.color;
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(q.pts[0][0], q.pts[0][1]);
      ctx.lineTo(q.pts[1][0], q.pts[1][1]);
      ctx.lineTo(q.pts[2][0], q.pts[2][1]);
      ctx.lineTo(q.pts[3][0], q.pts[3][1]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  };

  // Paint tool application on 64x64 texture
  const applyToolAt = (px: number, py: number, isInitialClick: boolean) => {
    if (!skinBufferRef.current) return;
    if (px < 0 || px >= 64 || py < 0 || py >= 64) return;

    const ctx = skinBufferRef.current.getContext('2d')!;

    if (tool === 'eyedropper') {
      const data = ctx.getImageData(px, py, 1, 1).data;
      if (data[3] > 0) {
        const hex =
          '#' +
          [data[0], data[1], data[2]]
            .map((v) => v.toString(16).padStart(2, '0'))
            .join('');
        setColor(hex);
        setTool('pencil');
      }
      return;
    }

    if (isInitialClick) {
      pushUndoState();
    }

    const paintSinglePixel = (x: number, y: number) => {
      if (x < 0 || x >= 64 || y < 0 || y >= 64) return;
      if (tool === 'pencil') {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      } else if (tool === 'eraser') {
        ctx.clearRect(x, y, 1, 1);
      } else if (tool === 'noise') {
        // Textured classic pixel variation
        const base = parseInt(color.slice(1), 16);
        const r = (base >> 16) & 255;
        const g = (base >> 8) & 255;
        const b = base & 255;
        const delta = Math.floor((Math.random() - 0.5) * 28);
        const clamp = (n: number) => Math.max(0, Math.min(255, n));
        ctx.fillStyle = `rgb(${clamp(r + delta)},${clamp(g + delta)},${clamp(
          b + delta
        )})`;
        ctx.fillRect(x, y, 1, 1);
      }
    };

    if (tool === 'fill' && isInitialClick) {
      const imgData = ctx.getImageData(0, 0, 64, 64);
      const data = imgData.data;
      const startIdx = (py * 64 + px) * 4;
      const tr = data[startIdx];
      const tg = data[startIdx + 1];
      const tb = data[startIdx + 2];
      const ta = data[startIdx + 3];

      const fillRgb = parseInt(color.slice(1), 16);
      const fr = (fillRgb >> 16) & 255;
      const fg = (fillRgb >> 8) & 255;
      const fb = fillRgb & 255;

      if (tr === fr && tg === fg && tb === fb && ta === 255) return;

      const visited = new Uint8Array(64 * 64);
      const queue: [number, number][] = [[px, py]];

      while (queue.length > 0) {
        const [cx, cy] = queue.pop()!;
        if (cx < 0 || cx >= 64 || cy < 0 || cy >= 64) continue;
        const key = cy * 64 + cx;
        if (visited[key]) continue;
        visited[key] = 1;

        const idx = key * 4;
        if (
          data[idx] === tr &&
          data[idx + 1] === tg &&
          data[idx + 2] === tb &&
          data[idx + 3] === ta
        ) {
          data[idx] = fr;
          data[idx + 1] = fg;
          data[idx + 2] = fb;
          data[idx + 3] = 255;
          queue.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
        }
      }
      ctx.putImageData(imgData, 0, 0);
    } else {
      paintSinglePixel(px, py);
      if (mirrorX) {
        // Mirror across the current region's horizontal center
        const reg = SKIN_REGIONS.find(
          (r) => px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h
        );
        if (reg) {
          const mirroredX = reg.x + (reg.w - 1 - (px - reg.x));
          paintSinglePixel(mirroredX, py);
        }
      }
    }

    renderPaintCanvas();
    render3DPreview();
  };

  const handlePaintPointer = (
    e: React.MouseEvent<HTMLCanvasElement>,
    isInitialClick: boolean
  ) => {
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = Math.floor(((e.clientX - rect.left) / rect.width) * 64);
    const py = Math.floor(((e.clientY - rect.top) / rect.height) * 64);
    applyToolAt(px, py, isInitialClick);
  };

  // Actions
  const handleImportPng = async () => {
    if (!window.mclegacy) return;
    const res = await window.mclegacy.importSkinFileDialog();
    if (res) {
      setPresetName(res.name);
      loadSkinFromDataUrl(res.dataUrl);
      setStatus(`Imported skin file '${res.name}.png'.`);
    }
  };

  const handleExportPng = async () => {
    if (!window.mclegacy || !skinBufferRef.current) return;
    const dataUrl = skinBufferRef.current.toDataURL('image/png');
    const ok = await window.mclegacy.exportSkinFileDialog(dataUrl, presetName);
    if (ok) {
      setStatus(`Exported '${presetName}.png' to disk.`);
    }
  };

  const handleLookupPlayerSkin = async () => {
    if (!window.mclegacy || !lookupUsername.trim()) return;
    setIsBusy(true);
    setStatus(`Fetching skin for '${lookupUsername.trim()}'...`);
    try {
      const res = await window.mclegacy.fetchSkinByUsername(
        lookupUsername.trim()
      );
      setPresetName(res.username);
      loadSkinFromDataUrl(res.skinDataUrl, res.variant);
      setStatus(`Loaded ${res.variant} skin from player '${res.username}'.`);
    } catch (err) {
      setStatus(cleanError(err), true);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveToWardrobe = async () => {
    if (!window.mclegacy || !skinBufferRef.current) return;
    const dataUrl = skinBufferRef.current.toDataURL('image/png');
    const item: SavedLocalSkin = {
      id: `skin-${Date.now()}`,
      name: presetName.trim() || 'Custom Skin',
      variant,
      dataUrl,
      createdDate: new Date().toISOString(),
    };
    const updated = await window.mclegacy.saveLocalSkin(item);
    onUpdateSavedSkins(updated);
    setStatus(`Saved '${item.name}' to local wardrobe.`);
  };

  const handleUploadSkinToMojang = async () => {
    if (!window.mclegacy || !skinBufferRef.current) return;
    if (activeAccount.type !== 'microsoft') {
      setStatus(
        'Please sign in with a Microsoft account first to apply your skin to Mojang.',
        true
      );
      return;
    }

    setIsBusy(true);
    setStatus(`Uploading ${variant} skin to Mojang Services...`);
    try {
      const dataUrl = skinBufferRef.current.toDataURL('image/png');
      const prof = await window.mclegacy.uploadSkinFromDataUrl(dataUrl, variant);
      setMcProfile(prof);
      setStatus(
        `Applied ${variant} skin to official account '${prof.name}'!`
      );
    } catch (err) {
      setStatus(cleanError(err), true);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSelectCape = async (capeId: string | null) => {
    if (!window.mclegacy) return;
    if (activeAccount.type !== 'microsoft') {
      setStatus('Sign in with a Microsoft account to change capes.', true);
      return;
    }

    setIsBusy(true);
    setStatus(capeId ? 'Equipping cape...' : 'Unequipping cape...');
    try {
      const prof = await window.mclegacy.setActiveCape(capeId);
      setMcProfile(prof);
      setActiveCapeId(capeId);
      loadCapeImage(capeId ? capeTextures[capeId] || null : null);
      setStatus(
        capeId
          ? `Equipped cape '${
              prof.capes.find((c) => c.id === capeId)?.alias || capeId
            }'.`
          : 'Cape unequipped.'
      );
    } catch (err) {
      setStatus(cleanError(err), true);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="mc-skin-tab-container">
      {/* Main 3-Column Classic Swing GroupBox Layout */}
      <div className="mc-skin-columns">
        {/* LEFT COLUMN: 3D Character Preview & Model Controls */}
        <fieldset
          className="mc-groupbox"
          style={{
            width: 215,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            flexShrink: 0,
          }}
        >
          <legend>3D Character Preview</legend>

          <div
            className="mc-skin-preview-box"
            onMouseDown={(e) => {
              isDragging3DRef.current = true;
              dragStartRef.current = {
                x: e.clientX,
                y: e.clientY,
                yaw,
                pitch,
              };
            }}
            onMouseMove={(e) => {
              if (!isDragging3DRef.current) return;
              const dx = e.clientX - dragStartRef.current.x;
              const dy = e.clientY - dragStartRef.current.y;
              setYaw(dragStartRef.current.yaw + dx * 0.015);
              setPitch(
                Math.max(
                  -1.1,
                  Math.min(1.1, dragStartRef.current.pitch + dy * 0.012)
                )
              );
            }}
            onMouseUp={() => {
              isDragging3DRef.current = false;
            }}
            onMouseLeave={() => {
              isDragging3DRef.current = false;
            }}
          >
            <canvas
              ref={previewCanvasRef}
              width={195}
              height={225}
              style={{ display: 'block', cursor: 'grab' }}
            />
            <div className="mc-skin-preview-hint">Drag to Rotate</div>
          </div>

          <div className="mc-form-row" style={{ justifyContent: 'space-between' }}>
            <span>Arm Model:</span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                className={`mc-btn ${variant === 'CLASSIC' ? 'active-tool' : ''}`}
                style={{ width: 68, height: 21, whiteSpace: 'nowrap', padding: '0 4px' }}
                onClick={() => setVariant('CLASSIC')}
              >
                Classic (4px)
              </button>
              <button
                className={`mc-btn ${variant === 'SLIM' ? 'active-tool' : ''}`}
                style={{ width: 62, height: 21, whiteSpace: 'nowrap', padding: '0 4px' }}
                onClick={() => setVariant('SLIM')}
              >
                Slim (3px)
              </button>
            </div>
          </div>

          <div className="mc-form-row" style={{ justifyContent: 'space-between' }}>
            <label
              className="mc-checkbox-label"
              style={{ whiteSpace: 'nowrap' }}
              onClick={() => setShowOverlay(!showOverlay)}
            >
              <span className="mc-checkbox-box">{showOverlay ? '✓' : ''}</span>
              <span>Outer Layer</span>
            </label>

            <button
              className="mc-btn"
              style={{ height: 21, padding: '0 8px', whiteSpace: 'nowrap' }}
              onClick={() => {
                setYaw(yaw + Math.PI);
              }}
            >
              Flip View
            </button>
          </div>

          <div style={{ display: 'flex', gap: 4, marginTop: 'auto' }}>
            <button
              className="mc-btn"
              style={{ flex: 1, height: 22 }}
              onClick={handleImportPng}
            >
              Import PNG...
            </button>
            <button
              className="mc-btn"
              style={{ flex: 1, height: 22 }}
              onClick={handleExportPng}
            >
              Export PNG...
            </button>
          </div>
        </fieldset>

        {/* CENTER COLUMN: 64x64 Pixel Skin Editor */}
        <fieldset
          className="mc-groupbox"
          style={{
            width: 345,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            flexShrink: 0,
          }}
        >
          <legend>64×64 Skin Pixel Editor</legend>

          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            {/* 256x256 Interactive Pixel Canvas */}
            <div className="mc-skin-canvas-wrapper">
              <canvas
                ref={paintCanvasRef}
                width={256}
                height={256}
                style={{ display: 'block', cursor: 'crosshair' }}
                onMouseDown={(e) => {
                  isPaintingRef.current = true;
                  handlePaintPointer(e, true);
                }}
                onMouseMove={(e) => {
                  if (!isPaintingRef.current) return;
                  if (tool === 'fill' || tool === 'eyedropper') return;
                  handlePaintPointer(e, false);
                }}
                onMouseUp={() => {
                  isPaintingRef.current = false;
                }}
                onMouseLeave={() => {
                  isPaintingRef.current = false;
                }}
              />
            </div>

            {/* Tool Strip & Swatches */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                flex: 1,
              }}
            >
              <button
                className={`mc-btn ${tool === 'pencil' ? 'active-tool' : ''}`}
                style={{ height: 22, width: '100%' }}
                onClick={() => setTool('pencil')}
              >
                Pencil
              </button>
              <button
                className={`mc-btn ${tool === 'noise' ? 'active-tool' : ''}`}
                style={{ height: 22, width: '100%', whiteSpace: 'nowrap' }}
                onClick={() => setTool('noise')}
              >
                Noise
              </button>
              <button
                className={`mc-btn ${tool === 'fill' ? 'active-tool' : ''}`}
                style={{ height: 22, width: '100%' }}
                onClick={() => setTool('fill')}
              >
                Bucket Fill
              </button>
              <button
                className={`mc-btn ${tool === 'eraser' ? 'active-tool' : ''}`}
                style={{ height: 22, width: '100%' }}
                onClick={() => setTool('eraser')}
              >
                Eraser
              </button>
              <button
                className={`mc-btn ${
                  tool === 'eyedropper' ? 'active-tool' : ''
                }`}
                style={{ height: 22, width: '100%' }}
                onClick={() => setTool('eyedropper')}
              >
                Pick Color
              </button>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  marginTop: 2,
                }}
              >
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  style={{
                    width: 28,
                    height: 22,
                    padding: 0,
                    border: '1px solid #666666',
                    cursor: 'pointer',
                  }}
                />
                <span style={{ fontFamily: 'monospace', fontSize: 10 }}>
                  {color.toUpperCase()}
                </span>
              </div>

              {/* 16 Classic Swatches */}
              <div className="mc-swatch-grid">
                {CLASSIC_PALETTE.map((sw) => (
                  <div
                    key={sw}
                    className="mc-swatch-cell"
                    style={{
                      backgroundColor: sw,
                      borderColor:
                        color.toLowerCase() === sw.toLowerCase()
                          ? '#000000'
                          : '#808080',
                    }}
                    onClick={() => setColor(sw)}
                  />
                ))}
              </div>

              <button
                className="mc-btn"
                style={{ height: 21, width: '100%', marginTop: 2 }}
                disabled={!canUndo}
                onClick={handleUndo}
              >
                Undo
              </button>
            </div>
          </div>

          {/* Bottom Editor Toggles */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: 'auto',
            }}
          >
            <label
              className="mc-checkbox-label"
              onClick={() => setShowGrid(!showGrid)}
            >
              <span className="mc-checkbox-box">{showGrid ? '✓' : ''}</span>
              <span>Show UV Guides</span>
            </label>

            <label
              className="mc-checkbox-label"
              onClick={() => setMirrorX(!mirrorX)}
            >
              <span className="mc-checkbox-box">{mirrorX ? '✓' : ''}</span>
              <span>Mirror Stroke</span>
            </label>

            <button
              className="mc-btn"
              style={{ height: 21 }}
              onClick={() => {
                pushUndoState();
                skinBufferRef.current = generateDefaultSteveSkinCanvas();
                renderPaintCanvas();
                render3DPreview();
                setStatus('Reset canvas to classic Steve texture.');
              }}
            >
              Reset Steve
            </button>
          </div>
        </fieldset>

        {/* RIGHT COLUMN: Capes, Player Lookup, Wardrobe & Mojang Upload */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          {/* Official Mojang Sync & Cape Selector */}
          <fieldset className="mc-groupbox">
            <legend>Mojang Account & Cape Selector</legend>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 4,
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                Account: <strong>{activeAccount.username}</strong> (
                {activeAccount.type === 'microsoft' ? 'Microsoft' : 'Offline'})
              </span>
              {activeAccount.type === 'microsoft' ? (
                <button
                  className="mc-btn"
                  style={{ height: 20 }}
                  disabled={isBusy}
                  onClick={() => refreshOfficialProfile(true)}
                >
                  Sync Profile
                </button>
              ) : (
                <button
                  className="mc-btn"
                  style={{ height: 20 }}
                  onClick={onOpenAccountModal}
                >
                  Sign In...
                </button>
              )}
            </div>

            <div className="mc-form-row">
              <span style={{ width: 42 }}>Cape:</span>
              <div
                className="mc-select-wrapper"
                style={{ flex: 1, height: 22 }}
              >
                <select
                  className="mc-select"
                  disabled={
                    activeAccount.type !== 'microsoft' ||
                    isBusy ||
                    !mcProfile ||
                    mcProfile.capes.length === 0
                  }
                  value={activeCapeId || ''}
                  onChange={(e) =>
                    handleSelectCape(e.target.value ? e.target.value : null)
                  }
                >
                  <option value="">
                    {activeAccount.type !== 'microsoft'
                      ? '(Sign in with Microsoft for Capes)'
                      : !mcProfile || mcProfile.capes.length === 0
                      ? 'No Capes Unlocked'
                      : 'None (No Cape Equipped)'}
                  </option>
                  {mcProfile?.capes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.alias}
                    </option>
                  ))}
                </select>
                <div className="mc-select-arrow">▼</div>
              </div>
            </div>

            <button
              className="mc-btn"
              style={{
                width: '100%',
                height: 24,
                fontWeight: 'bold',
                marginTop: 4,
              }}
              disabled={isBusy || activeAccount.type !== 'microsoft'}
              onClick={handleUploadSkinToMojang}
            >
              {isBusy
                ? 'Syncing with Mojang...'
                : 'Apply & Upload Skin to Minecraft.net'}
            </button>
          </fieldset>

          {/* Copy Skin From Username */}
          <fieldset className="mc-groupbox">
            <legend>Import Skin by Player Name</legend>
            <div className="mc-form-row">
              <input
                className="mc-input"
                style={{ flex: 1 }}
                placeholder="Enter Java username (e.g. Notch)..."
                value={lookupUsername}
                onChange={(e) => setLookupUsername(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleLookupPlayerSkin();
                }}
              />
              <button
                className="mc-btn"
                style={{ width: 68, height: 21 }}
                disabled={isBusy || !lookupUsername.trim()}
                onClick={handleLookupPlayerSkin}
              >
                Grab Skin
              </button>
            </div>
          </fieldset>

          {/* Local Skin Wardrobe */}
          <fieldset
            className="mc-groupbox"
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <legend>Saved Skins Wardrobe ({savedSkins.length})</legend>

            <div className="mc-form-row">
              <input
                className="mc-input"
                style={{ flex: 1 }}
                placeholder="Skin preset name..."
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
              />
              <button
                className="mc-btn"
                style={{ width: 78, height: 21 }}
                onClick={handleSaveToWardrobe}
              >
                Save Preset
              </button>
            </div>

            <div className="mc-table-box" style={{ flex: 1 }}>
              <div className="mc-table-header">
                <div className="mc-table-header-cell" style={{ flex: 1 }}>
                  Preset Name
                </div>
                <div className="mc-table-header-cell" style={{ width: 55 }}>
                  Model
                </div>
                <div className="mc-table-header-cell" style={{ width: 48 }}>
                  Action
                </div>
              </div>
              <div className="mc-table-body">
                {savedSkins.map((sk) => (
                  <div
                    key={sk.id}
                    className="mc-table-row"
                    onClick={() => {
                      setPresetName(sk.name);
                      loadSkinFromDataUrl(sk.dataUrl, sk.variant);
                      setStatus(`Loaded '${sk.name}' from wardrobe.`);
                    }}
                  >
                    <div className="mc-table-cell" style={{ flex: 1 }}>
                      {sk.name}
                    </div>
                    <div className="mc-table-cell" style={{ width: 55 }}>
                      {sk.variant}
                    </div>
                    <div className="mc-table-cell" style={{ width: 48 }}>
                      <span
                        className="mc-link"
                        style={{ color: '#c92a2a', fontSize: 10 }}
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (!window.mclegacy) return;
                          const list = await window.mclegacy.deleteLocalSkin(
                            sk.id
                          );
                          onUpdateSavedSkins(list);
                        }}
                      >
                        Delete
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </fieldset>
        </div>
      </div>

      {/* Bottom Status Bar */}
      <div
        className="mc-skin-statusbar"
        style={{ color: isError ? '#c92a2a' : '#222222' }}
      >
        {statusMessage}
      </div>
    </div>
  );
};

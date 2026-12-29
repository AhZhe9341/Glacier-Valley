export const WORLD = {
  TERRAIN_SIZE: 440,
  HALF_SIZE: 220,
  GRID_SEGMENTS: 256,
  DATA_TEX_SIZE: 512,
  WATER_LEVEL: 0.0,
  MAX_PIXEL_RATIO: 2.0,
};

export const PIER = {
  x: 14.0,
  zStart: 50.6,
  zEnd: 35.6,
  rampEndZ: 52.2,
  deckY: 0.92,
  width: 3.0,
};

export const CABIN = {
  x: -9.5,
  z: -62.0,
  yaw: 0.16,
  floorY: 4.10,
  halfW: 3.1,
  halfD: 2.6,
  clearRadius: 8.2,
};

export const WEATHER_PRESETS = {
  clear: {
    id: 'clear',
    label: '晴朗',
    cloudCover: 0.34,
    cloudDarkness: 0.0,
    fogMult: 1.0,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    wetness: 0.0,
    snowLineDrop: 0.0,
    windBoost: 0.0,
    stormEnergy: 0.0,
  },
  mist: {
    id: 'mist',
    label: '谷雾',
    cloudCover: 0.62,
    cloudDarkness: 0.14,
    fogMult: 2.35,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    wetness: 0.25,
    snowLineDrop: 0.0,
    windBoost: -0.2,
    stormEnergy: 0.0,
  },
  rain: {
    id: 'rain',
    label: '细雨',
    cloudCover: 0.80,
    cloudDarkness: 0.34,
    fogMult: 1.65,
    rainIntensity: 0.72,
    snowIntensity: 0.0,
    wetness: 0.88,
    snowLineDrop: 0.0,
    windBoost: 0.35,
    stormEnergy: 0.12,
  },
  storm: {
    id: 'storm',
    label: '雷雨',
    cloudCover: 0.92,
    cloudDarkness: 0.56,
    fogMult: 1.95,
    rainIntensity: 1.0,
    snowIntensity: 0.0,
    wetness: 1.0,
    snowLineDrop: 0.0,
    windBoost: 0.85,
    stormEnergy: 1.0,
  },
  snow: {
    id: 'snow',
    label: '飞雪',
    cloudCover: 0.74,
    cloudDarkness: 0.18,
    fogMult: 1.85,
    rainIntensity: 0.0,
    snowIntensity: 1.0,
    wetness: 0.10,
    snowLineDrop: 17.5,
    windBoost: 0.25,
    stormEnergy: 0.0,
  },
};

export const COVER_SHOT = {
  pos: [9.8, 3.12, 49.2],
  yaw: -0.25,
  pitch: -0.042,
  transitionSec: 1.2,
};

export const VIEWPOINTS = [
  {
    id: 'pier',
    label: '湖畔栈道',
    pos: [14.0, 2.65, 46.5],
    yaw: 0.12,
    pitch: -0.04,
  },
  {
    id: 'cabin',
    label: '北岸木屋',
    pos: [-1.8, 3.5, -55.0],
    yaw: 0.88,
    pitch: 0.02,
  },
  {
    id: 'stream',
    label: '冰川溪口',
    pos: [-65.5, 5.2, -55.5],
    yaw: -2.35,
    pitch: -0.07,
  },
  {
    id: 'overlook',
    label: '东岸眺望',
    pos: [88.0, 14.0, 28.0],
    yaw: 1.28,
    pitch: -0.10,
  },
  {
    id: 'west_trail',
    label: '松林古道',
    pos: [-74.0, 7.2, 28.0],
    yaw: -1.18,
    pitch: -0.04,
  },
  {
    id: 'north_ridge',
    label: '北岭雪坡',
    pos: [22.0, 36.4, -96.0],
    yaw: -3.02,
    pitch: -0.22,
  },
];

export const LANDMARKS = [
  {
    id: 'pier',
    name: '南岸风化木栈道 · 1,680m',
    pos: [14.0, 42.0],
    radius: 17.0,
    captions: {
      dawn: '薄雾紧贴水面漂移，旧木板仍留着昨夜的寒露。',
      day: '清冽冰川水透出湖底卵石，北峰倒影在微风里碎开。',
      dusk: '斜阳拉长了木桩的倒影，整座雪谷沉入琥珀余晖。',
      night: '银河静悬在北岭之上，湖面只剩微弱的星辉与拍岸轻响。',
    },
  },
  {
    id: 'cabin',
    name: '北岸北欧原木避难所 · 1,684m',
    pos: [-9.5, -62.0],
    radius: 17.5,
    captions: {
      dawn: '石烟囱升起细长白烟，晨雾在木屋檐前缓缓散开。',
      day: '原木小屋静倚在北峰脚下，门前碎石滩正好停靠小舟。',
      dusk: '暖黄窗灯刚亮起来，屋内壁炉松木噼啪作响。',
      night: '极光与星辉洒满坡顶，窗格暖光隔湖映向南岸栈道。',
    },
  },
  {
    id: 'stream',
    name: '西北冰川溪口 · 1,692m',
    pos: [-58.0, -53.0],
    radius: 20.0,
    captions: {
      dawn: '融雪山涧冲刷过花岗岩沟壑，在晨雾里汇入深湖。',
      day: '冷冽溪水带着白色碎沫跌进湖湾，水声盖过了风。',
      dusk: '暮色染暗了岩壁，溪口白浪仍泛着最后一线冷光。',
      night: '黑夜里听觉格外敏锐，冰川融水昼夜不息地奔涌。',
    },
  },
  {
    id: 'cairn_east',
    name: '东坡堆石路标 · 1,718m',
    pos: [85.0, 24.0],
    radius: 19.0,
    captions: {
      dawn: '徒步者留下的堆石在第一缕阳光里投出细长阴影。',
      day: '从东坡回望，湖盆、针叶林带与雪线层次分明。',
      dusk: '远山山脊的投影正一寸寸漫过整片高山草甸。',
      night: '高处寒风渐紧，云影在月光下缓缓滑过山脊。',
    },
  },
  {
    id: 'west_woods',
    name: '西岸冷杉林径 · 1,704m',
    pos: [-74.0, 28.0],
    radius: 19.0,
    captions: {
      dawn: '低角度日光穿过冷杉枝叶，林间泛起清冷的潮气。',
      day: '倒伏的苔藓枯木静静横卧在草甸边，山鹰在高空盘旋。',
      dusk: '林下微尘在斜射光束里浮沉，风声拂过针叶沙沙作响。',
      night: '冷杉剪影围成天然屏障，林间只余深沉而平缓的松涛。',
    },
  },
];

export const TOUR_CONTROL_POINTS = [
  [14.0, 52.5],
  [14.0, 39.5],
  [22.0, 52.0],
  [54.0, 48.0],
  [78.0, 20.0],
  [72.0, -24.0],
  [36.0, -58.0],
  [-18.0, -64.0],
  [-61.0, -55.0],
  [-78.0, -14.0],
  [-74.0, 28.0],
  [-42.0, 58.0],
  [-8.0, 60.0],
];

export const CAIRN_SPOTS = [
  [24.5, 53.2],
  [84.5, 23.5],
  [-65.0, -51.5],
  [-71.5, 24.0],
];


export const QUALITY_TIERS = {
  low: {
    id: 'low',
    label: '低',
    maxPixelRatio: 1.0,
    reflectionScale: 0.28,
    reflSkipFrames: 2,
    shadowMapSize: 1024,
    bloomEnabled: 0,
    hmShadowSteps: 6,
    godRaySteps: 10,
    minGovScale: 0.65,
  },
  medium: {
    id: 'medium',
    label: '中',
    maxPixelRatio: 1.5,
    reflectionScale: 0.38,
    reflSkipFrames: 1,
    shadowMapSize: 2048,
    bloomEnabled: 1,
    hmShadowSteps: 10,
    godRaySteps: 14,
    minGovScale: 0.72,
  },
  high: {
    id: 'high',
    label: '高',
    maxPixelRatio: 2.0,
    reflectionScale: 0.45,
    reflSkipFrames: 1,
    shadowMapSize: 2048,
    bloomEnabled: 1,
    hmShadowSteps: 14,
    godRaySteps: 18,
    minGovScale: 0.78,
  },
};


export const SEASON_PRESETS = {
  summer: {
    id: 'summer',
    label: '初夏',
    autumn: 0.0,
    winter: 0.0,
    snowLineDrop: 0.0,
    auroraBoost: 0.78,
  },
  autumn: {
    id: 'autumn',
    label: '深秋',
    autumn: 1.0,
    winter: 0.0,
    snowLineDrop: 6.5,
    auroraBoost: 1.0,
  },
  winter: {
    id: 'winter',
    label: '隆冬',
    autumn: 0.0,
    winter: 1.0,
    snowLineDrop: 25.5,
    auroraBoost: 1.32,
  },
};

// Configuración común a la web y a la ejecución en Node.
// Arquitectura en dos pasos: 1) detector de personas (COCO), 2) detector de EPI (SafetyVision).
import { T } from '../i18n.js';

export const MODELS = {
  persons: {
    name: 'YOLO11s COCO',
    file: 'models/yolo11s_coco.onnx',
    sha256: 'f62f77a17435bdc9f729dc2a02d340bbf87e0c0690c938993fc7307dba6b9a32',
    size: 640,
    classes: ['person'],          // solo nos interesa la clase 0 de COCO; el resto se ignora
    use: ['person'],
    thresholds: { person: 0.30 },
  },
  ppe: {
    name: 'SafetyVision YOLOv8s v2',
    file: 'models/best_640.onnx', // igual al v2/best_640.onnx publicado en Hugging Face
    sha256: 'ea18ae903a566e8fa76f3ee1c503075522dca269269315e9c862efa170430b35',
    size: 640,
    classes: ['Fall-Detected', 'Gloves', 'Goggles', 'Hardhat', 'Mask', 'NO-Gloves', 'NO-Goggles',
      'NO-Hardhat', 'NO-Mask', 'NO-Safety Vest', 'No_Harness', 'Person', 'Safety Vest'],
    use: ['Hardhat', 'NO-Hardhat', 'Safety Vest', 'NO-Safety Vest'],
    // NO-Safety Vest es la clase más débil del modelo (mAP 0,39).
    thresholds: { Hardhat: 0.35, 'NO-Hardhat': 0.40, 'Safety Vest': 0.35, 'NO-Safety Vest': 0.35 },
  },
};

export const THRESHOLDS = {
  nmsIou: 0.45,
  // Casco y "sin casco" sobre la misma cabeza: se queda la más segura.
  conflictIou: 0.4,
  // Por debajo de esta altura (fracción del lado mayor de la foto) la persona es "no verificable".
  minPersonHeightRel: 0.08,
  // Para deducir "no cumple" por ausencia la persona tiene que verse grande.
  deduceMinHeightRel: { casco: 0.15, chaleco: 0.08 },
  // Señal de color alta visibilidad en el torso (fracción de píxeles amarillo/naranja flúor).
  hiVisOk: 0.10,      // por encima: lleva prenda de alta visibilidad
  hiVisNone: 0.02,    // por debajo (y torso visible): no la lleva
};

// EPI que se comprueban: clase "presente", clase "falta" y zona del cuerpo donde se busca.
// zone = [desde, hasta] como fracción de la altura de la persona, medida desde arriba.
export const CHECKS = [
  { key: 'casco', tag: T`C`, label: T`Casco`, missing: T`sin casco`, ok: 'Hardhat', ko: 'NO-Hardhat', zone: [-0.15, 0.35] },
  { key: 'chaleco', tag: T`CH`, label: T`Chaleco`, missing: T`sin chaleco`, ok: 'Safety Vest', ko: 'NO-Safety Vest', zone: [0.12, 0.80] },
];

// «sin casco», «sin chaleco»
export const missingText = key => CHECKS.find(c => c.key === key).missing;

// Si true, una persona grande, con la zona del EPI visible y sin el EPI detectado cuenta como
// "no cumple (deducido)" en lugar de "no verificable". Se marca con * en la copia y en el JSON.
// Casco: no. De espaldas el modelo a menudo no ve un casco que sí está, así que no encontrarlo no
// prueba la falta; hace falta que detecte una cabeza descubierta.
export const INFER_MISSING = { casco: false, chaleco: true };

// Estilo estandarizado de la copia marcada.
export const STYLE = {
  states: {
    ok: { color: '#1E9E4A', label: T`Cumple` },
    ko: { color: '#D7263D', label: T`No cumple` },
    nv: { color: '#F2A900', label: T`No verificable` },
  },
  font: '"Segoe UI", Arial, sans-serif',
  ink: '#111111',
  band: '#111111',
  bandText: '#FFFFFF',
  outputWidth: 1600,
};

export const MODEL_LABEL = `${MODELS.persons.name} + ${MODELS.ppe.name}`;

// Vídeo: muestreo, seguimiento de personas y persistencia.
export const VIDEO = {
  fps: 5,              // muestras por segundo (para seguir a la gente)
  minFps: 2,
  maxSamples: 900,     // a partir de 3 min se reduce el muestreo, sin bajar de minFps
  maxSide: 1920,       // los vídeos más grandes se reducen a este lado mayor
  tileOverlap: 200,    // solape entre mosaicos; debe superar la altura de una persona lejana
  lowScore: 0.15,      // detecciones dudosas: solo continúan a una persona ya seguida
  highScore: 0.40,
  newTrackScore: 0.50, // confianza para empezar a seguir a alguien
  maxLostS: 1.5,       // tiempo que puede desaparecer sin contarse como otra persona
  minTrackS: 0.8,      // tiempo mínimo en plano para contarla
  minMeanScore: 0.50,
  minMeanScoreMoving: 0.30, // basta con esto si se desplaza por la escena
  ppeEveryS: 0.4,      // cada cuánto se comprueban los EPI de cada persona
  minPpePx: 150,       // altura mínima de la persona (px) para opinar sobre sus EPI
  // Casco "cumple": el recorte de cuerpo y el de cabeza, por separado, confunden gorras con cascos, pero
  // rara vez los dos. Fracción media de aciertos exigida, mínimo en cada uno y parte del tiempo con la cabeza a la vista.
  helmetOkMean: 0.45, helmetOkEach: 0.10, helmetMinVisible: 0.5,
  persistS: 2,         // una falta tiene que durar esto para ser incidencia
  maxSnapshots: 12,
};

import { FrameMetrics, LightingStatus, PostureStatus, StillnessStatus } from '../types';

const SAMPLE_WIDTH = 160;
const SAMPLE_HEIGHT = 90;
const PIXEL_DIFF_THRESHOLD = 22;

export class BodyLanguageAnalyzer {
  private prevLuma: Float32Array | null = null;
  private baselineLuma: Float32Array | null = null;
  private smoothedCenterX = 0.5;
  private smoothedCenterY = 0.42;
  private smoothedMotion = 0;
  private workCanvas: HTMLCanvasElement;
  private workCtx: CanvasRenderingContext2D | null;

  constructor() {
    this.workCanvas = document.createElement('canvas');
    this.workCanvas.width = SAMPLE_WIDTH;
    this.workCanvas.height = SAMPLE_HEIGHT;
    this.workCtx = this.workCanvas.getContext('2d', { willReadFrequently: true });
  }

  public reset(): void {
    this.prevLuma = null;
    this.baselineLuma = null;
    this.smoothedCenterX = 0.5;
    this.smoothedCenterY = 0.42;
    this.smoothedMotion = 0;
  }

  public calibrateBaseline(video: HTMLVideoElement): boolean {
    if (!this.workCtx || video.readyState < 2) return false;
    this.workCtx.drawImage(video, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    const { data } = this.workCtx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    const total = SAMPLE_WIDTH * SAMPLE_HEIGHT;
    const luma = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      luma[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    }
    this.baselineLuma = luma;
    return true;
  }

  public analyzeFrame(video: HTMLVideoElement, mirror = true): FrameMetrics | null {
    if (!this.workCtx || video.readyState < 2 || video.videoWidth === 0) {
      return null;
    }

    this.workCtx.save();
    if (mirror) {
      this.workCtx.translate(SAMPLE_WIDTH, 0);
      this.workCtx.scale(-1, 1);
    }
    this.workCtx.drawImage(video, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    this.workCtx.restore();

    const { data } = this.workCtx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    const total = SAMPLE_WIDTH * SAMPLE_HEIGHT;
    const currLuma = new Float32Array(total);

    let sumLuma = 0;
    let sumLumaSq = 0;

    // Focus center region for accurate face/upper-body brightness check
    let centerSum = 0;
    let centerCount = 0;

    let motionCount = 0;
    let weightSum = 0;
    let weightedX = 0;
    let weightedY = 0;

    for (let y = 0; y < SAMPLE_HEIGHT; y++) {
      const inCenterY = y >= SAMPLE_HEIGHT * 0.15 && y <= SAMPLE_HEIGHT * 0.85;
      for (let x = 0; x < SAMPLE_WIDTH; x++) {
        const i = y * SAMPLE_WIDTH + x;
        const idx = i * 4;
        const l = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        currLuma[i] = l;
        sumLuma += l;
        sumLumaSq += l * l;

        if (inCenterY && x >= SAMPLE_WIDTH * 0.25 && x <= SAMPLE_WIDTH * 0.75) {
          centerSum += l;
          centerCount++;
        }

        if (this.prevLuma) {
          const delta = Math.abs(l - this.prevLuma[i]);
          if (delta > PIXEL_DIFF_THRESHOLD) {
            motionCount++;
            const nx = x / SAMPLE_WIDTH;
            const ny = y / SAMPLE_HEIGHT;
            weightedX += nx * delta;
            weightedY += ny * delta;
            weightSum += delta;
          }
        }
      }
    }

    // If a baseline frame exists, blend subject position gently using baseline delta
    if (this.baselineLuma && weightSum < 200) {
      let baseW = 0;
      let baseX = 0;
      let baseY = 0;
      for (let y = 0; y < SAMPLE_HEIGHT; y++) {
        for (let x = 0; x < SAMPLE_WIDTH; x++) {
          const i = y * SAMPLE_WIDTH + x;
          const diff = Math.abs(currLuma[i] - this.baselineLuma[i]);
          if (diff > 18) {
            baseW += diff;
            baseX += (x / SAMPLE_WIDTH) * diff;
            baseY += (y / SAMPLE_HEIGHT) * diff;
          }
        }
      }
      if (baseW > 400) {
        weightedX = baseX;
        weightedY = baseY;
        weightSum = baseW;
      }
    }

    this.prevLuma = currLuma;

    const meanLuma = sumLuma / total;
    const variance = Math.max(0, sumLumaSq / total - meanLuma * meanLuma);
    const contrast = Math.sqrt(variance);
    const subjectLuma = centerCount > 0 ? centerSum / centerCount : meanLuma;

    const rawMotionPercent = Math.min(100, (motionCount / total) * 100);
    this.smoothedMotion = this.smoothedMotion * 0.72 + rawMotionPercent * 0.28;

    const hasMotionCentroid = weightSum > 180;
    if (hasMotionCentroid) {
      const targetX = weightedX / weightSum;
      const targetY = weightedY / weightSum;
      this.smoothedCenterX = this.smoothedCenterX * 0.8 + targetX * 0.2;
      this.smoothedCenterY = this.smoothedCenterY * 0.8 + targetY * 0.2;
    }

    const horizontalDrift = Math.abs(this.smoothedCenterX - 0.5);
    // Ideal eye/upper-torso anchor is slightly above vertical midpoint (~0.40)
    const verticalDrift = Math.abs(this.smoothedCenterY - 0.4);

    const framingPenalty = horizontalDrift * 150 + verticalDrift * 110;
    const framingScore = Math.max(15, Math.min(100, Math.round(100 - framingPenalty)));

    // Map motion percent to composure/stillness score
    // Normal blinking/subtle nodding sits ~0.5% - 4%; fidgeting rises above 8%
    const stillnessScore = Math.max(
      10,
      Math.min(100, Math.round(100 - Math.max(0, this.smoothedMotion - 1.2) * 6.5))
    );

    let lightingStatus: LightingStatus = 'optimal';
    if (subjectLuma < 72) {
      lightingStatus = 'too-dark';
    } else if (subjectLuma > 205) {
      lightingStatus = 'overexposed';
    }

    let postureStatus: PostureStatus = 'centered';
    if (!hasMotionCentroid && !this.baselineLuma && this.smoothedMotion < 0.15) {
      postureStatus = 'no-motion';
    } else if (horizontalDrift > 0.17) {
      postureStatus = 'off-center';
    } else if (this.smoothedCenterY > 0.62) {
      postureStatus = 'too-low';
    } else if (this.smoothedCenterY < 0.22) {
      postureStatus = 'too-high';
    }

    let stillnessStatus: StillnessStatus = 'composed';
    if (this.smoothedMotion >= 9.5) {
      stillnessStatus = 'restless';
    } else if (this.smoothedMotion >= 4.2) {
      stillnessStatus = 'active';
    }

    return {
      timestamp: Date.now(),
      luminance: Math.round(subjectLuma),
      motionPercent: Number(this.smoothedMotion.toFixed(1)),
      stillnessScore,
      centerX: Number(this.smoothedCenterX.toFixed(3)),
      centerY: Number(this.smoothedCenterY.toFixed(3)),
      horizontalDrift: Number(horizontalDrift.toFixed(3)),
      framingScore,
      contrast: Math.round(contrast),
      lightingStatus,
      postureStatus,
      stillnessStatus,
    };
  }
}

export function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildCoachingCues(metrics: FrameMetrics | null): { title: string; advice: string; tone: 'good' | 'warn' }[] {
  if (!metrics) return [];

  const cues: { title: string; advice: string; tone: 'good' | 'warn' }[] = [];

  if (metrics.lightingStatus === 'too-dark') {
    cues.push({
      title: 'Low front lighting',
      advice: 'Face a window or place a soft lamp behind your screen so interviewers can read your expressions clearly.',
      tone: 'warn',
    });
  } else if (metrics.lightingStatus === 'overexposed') {
    cues.push({
      title: 'Bright glare detected',
      advice: 'Reduce direct backlight or dim overhead lamps to avoid washing out facial detail.',
      tone: 'warn',
    });
  } else {
    cues.push({
      title: 'Balanced exposure',
      advice: 'Subject luminance is inside the optimal interview range for clear eye contact and facial contrast.',
      tone: 'good',
    });
  }

  if (metrics.postureStatus === 'off-center') {
    cues.push({
      title: 'Shift toward center',
      advice: 'Re-center your chair inside the framing rectangle so your shoulders sit evenly across the frame.',
      tone: 'warn',
    });
  } else if (metrics.postureStatus === 'too-low') {
    cues.push({
      title: 'Low head alignment',
      advice: 'Sit taller or tilt your camera slightly downward to avoid appearing slumped in the lower third.',
      tone: 'warn',
    });
  } else if (metrics.postureStatus === 'too-high') {
    cues.push({
      title: 'High head alignment',
      advice: 'Leave a small margin of headroom above your head and lower the camera toward eye level.',
      tone: 'warn',
    });
  } else {
    cues.push({
      title: 'Aligned framing',
      advice: 'Your active head and shoulder zone sits comfortably near the upper-center eye-line guide.',
      tone: 'good',
    });
  }

  if (metrics.stillnessStatus === 'restless') {
    cues.push({
      title: 'High movement detected',
      advice: 'Try anchoring your feet flat on the floor and resting forearms lightly on the desk between gestures.',
      tone: 'warn',
    });
  } else if (metrics.stillnessStatus === 'active') {
    cues.push({
      title: 'Expressive movement',
      advice: 'Natural hand gestures add warmth. Keep torso swaying minimal during key technical answers.',
      tone: 'good',
    });
  } else {
    cues.push({
      title: 'Steady composure',
      advice: 'Calm, controlled posture projects confidence. Remember to nod naturally while listening.',
      tone: 'good',
    });
  }

  return cues;
}
